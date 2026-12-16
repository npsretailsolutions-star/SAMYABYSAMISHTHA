import { prisma } from "@/lib/prisma";
import { isWelcomeEligible } from "@/lib/welcome";
import { COD_CHARGE } from "@/lib/constants";
import { computeAutoPricing } from "@/lib/offers";
import { getActiveOffers } from "@/lib/offersServer";
import { sendOrderNotificationEmail, sendCustomerOrderConfirmationEmail } from "@/lib/email";
import type { Product, ProductVariant } from "@prisma/client";
import { markCartRecovered } from "@/lib/abandonedCart";
import { rememberOrderAddress } from "@/lib/addresses";
import { sendMetaEvent, type CapiRequestContext } from "@/lib/metaCapi";

export class OrderValidationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export type CartItemInput = {
  productId: string;
  quantity: number;
  variantId?: string;
  giftCharge?: number;
  giftNote?: string;
  isGiftItem?: boolean;
};

type ProductWithVariants = Product & {
  variants: ProductVariant[];
  category: { slug: string; name: string };
};

export type OrderQuote = {
  products: ProductWithVariants[];
  subtotal: number;
  discount: number;
  codCharge: number;
  giftTotal: number;
  couponCode: string | null;
  total: number;
};

export async function quoteOrder(
  items: CartItemInput[],
  couponCode?: string,
  paymentMethod: "COD" | "RAZORPAY" = "RAZORPAY",
  /** Subscriber status decided earlier (webhook: no visitor cookies). Default: read from this request's cookie. */
  welcomeEligibleOverride?: boolean
): Promise<OrderQuote> {
  const productIds = items.map((i) => i.productId);
  const products = await prisma.product.findMany({
    where: { id: { in: productIds } },
    include: { variants: true, category: { select: { slug: true, name: true } } },
  });

  if (products.length !== productIds.length) {
    throw new OrderValidationError("Some products were not found");
  }

  // Gifting-category products and Build-Your-Own bouquet/hamper items are prepaid only.
  const hasGiftItem = items.some((item) => {
    if (item.isGiftItem) return true;
    const product = products.find((p) => p.id === item.productId);
    return product?.category.slug === "gifting";
  });
  if (hasGiftItem && paymentMethod === "COD") {
    throw new OrderValidationError(
      "Cash on Delivery is not available for Gifting / bouquet / hamper items. Please pay online."
    );
  }

  for (const item of items) {
    const product = products.find((p) => p.id === item.productId);
    if (!product) {
      throw new OrderValidationError("A product was not found");
    }
    if (item.variantId) {
      const variant = product.variants.find((v) => v.id === item.variantId);
      if (!variant || variant.stock < item.quantity) {
        throw new OrderValidationError(
          `Insufficient stock for ${product.name} (${variant?.label || "selected option"})`
        );
      }
    } else if (product.stock < item.quantity) {
      throw new OrderValidationError(`Insufficient stock for ${product.name}`);
    }
  }

  const subtotal = items.reduce((sum, item) => {
    const product = products.find((p) => p.id === item.productId)!;
    return sum + product.price * item.quantity;
  }, 0);
  const giftTotal = items.reduce((sum, item) => sum + (item.giftCharge || 0), 0);

  // Automatic offers managed in Admin → Coupons: flat-price bundles are final (they
  // don't stack with the % offer), and the % offer applies to the rest of the cart.
  const [offers, welcomeEligible] = await Promise.all([
    getActiveOffers(),
    welcomeEligibleOverride ?? isWelcomeEligible(),
  ]);
  const pricing = computeAutoPricing(
    items.map((item) => {
      const product = products.find((p) => p.id === item.productId)!;
      return {
        price: product.price,
        quantity: item.quantity,
        categorySlug: product.category.slug,
        categoryName: product.category.name,
        sku: product.sku,
      };
    }),
    subtotal,
    offers,
    welcomeEligible
  );
  const remainingSubtotal = pricing.remainingSubtotal;
  let autoDiscount = pricing.percentDiscount;
  let resolvedCouponCode: string | null = null;
  if (couponCode) {
    const code = couponCode.trim().toUpperCase();
    const coupon = await prisma.coupon.findUnique({ where: { code } });
    if (
      coupon &&
      coupon.isActive &&
      (!coupon.expiresAt || coupon.expiresAt >= new Date()) &&
      (coupon.usageLimit === null || coupon.usedCount < coupon.usageLimit) &&
      subtotal >= coupon.minOrderValue
    ) {
      const couponDiscount =
        coupon.type === "PERCENT"
          ? Math.round((remainingSubtotal * coupon.value) / 100)
          : Math.min(coupon.value, remainingSubtotal);
      if (couponDiscount > autoDiscount) {
        autoDiscount = couponDiscount;
        resolvedCouponCode = coupon.code;
      }
    }
  }

  // Extra incentive discount for paying online, on top of the base discount above.
  if (paymentMethod === "RAZORPAY") {
    autoDiscount += pricing.prepaidDiscount;
  }
  const discount = pricing.bundleDiscount + autoDiscount;
  const codCharge = paymentMethod === "COD" ? COD_CHARGE : 0;

  return {
    products,
    subtotal,
    discount,
    codCharge,
    giftTotal,
    couponCode: resolvedCouponCode,
    total: subtotal - discount + codCharge + giftTotal,
  };
}

export type ShippingInfo = {
  customerName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  notes?: string;
};

export async function createOrderRecord(
  shipping: ShippingInfo,
  items: CartItemInput[],
  quote: OrderQuote,
  payment: {
    paymentMethod: "COD" | "RAZORPAY";
    paymentStatus: "PENDING" | "PAID";
    status?: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
  },
  customerId?: string | null,
  /** Visitor's IP/UA/Meta cookies for the Conversions API (needed when called from a webhook). */
  metaContext?: CapiRequestContext
) {
  const { products, subtotal, discount, codCharge, giftTotal, couponCode, total } = quote;

  const order = await prisma.$transaction(async (tx) => {
    const counter = await tx.orderCounter.upsert({
      where: { id: "default" },
      create: { id: "default", value: 2026001 },
      update: { value: { increment: 1 } },
    });
    const orderNumber = `SBS${counter.value}`;

    const created = await tx.order.create({
      data: {
        orderNumber,
        customerName: shipping.customerName,
        email: shipping.email,
        phone: shipping.phone,
        address: shipping.address,
        city: shipping.city,
        state: shipping.state,
        pincode: shipping.pincode,
        notes: shipping.notes,
        customerId: customerId || null,
        subtotal,
        discount,
        codCharge,
        giftTotal,
        couponCode,
        total,
        status: payment.status || "PENDING",
        paymentMethod: payment.paymentMethod,
        paymentStatus: payment.paymentStatus,
        razorpayOrderId: payment.razorpayOrderId || null,
        razorpayPaymentId: payment.razorpayPaymentId || null,
        items: {
          create: items.map((item) => {
            const product = products.find((p) => p.id === item.productId)!;
            const variant = item.variantId
              ? product.variants.find((v) => v.id === item.variantId)
              : undefined;
            const image = variant
              ? JSON.parse(variant.images)[0]
              : JSON.parse(product.images)[0];
            return {
              productId: product.id,
              variantId: variant?.id || null,
              variantLabel: variant?.label || null,
              sku: variant?.sku || product.sku || null,
              name: product.name,
              price: product.price,
              quantity: item.quantity,
              image: image || null,
              giftCharge: item.giftCharge || 0,
              giftNote: item.giftNote || null,
            };
          }),
        },
      },
      include: { items: true },
    });

    for (const item of items) {
      if (item.variantId) {
        await tx.productVariant.update({
          where: { id: item.variantId },
          data: { stock: { decrement: item.quantity } },
        });
      } else {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { decrement: item.quantity } },
        });
      }
    }

    if (couponCode) {
      await tx.coupon.update({
        where: { code: couponCode },
        data: { usedCount: { increment: 1 } },
      });
    }

    return created;
  });


  const emailPayload = {
    orderNumber: order.orderNumber,
    customerName: order.customerName,
    email: order.email,
    phone: order.phone,
    address: order.address,
    city: order.city,
    state: order.state,
    pincode: order.pincode,
    subtotal: order.subtotal,
    discount: order.discount,
    codCharge: order.codCharge,
    giftTotal: order.giftTotal,
    total: order.total,
    paymentMethod: order.paymentMethod,
    items: order.items.map((i) => ({
      name: i.name,
      variantLabel: i.variantLabel,
      sku: i.sku,
      price: i.price,
      quantity: i.quantity,
    })),
  };

  await markCartRecovered(order.email, order.orderNumber).catch((e) => console.error("Abandoned cart", e));
  // Logged-in customer: remember this delivery address in My Account → Addresses (and fill a missing phone).
  if (customerId) {
    await rememberOrderAddress(customerId, {
      name: order.customerName,
      phone: order.phone,
      address: order.address,
      city: order.city,
      state: order.state,
      pincode: order.pincode,
    }).catch((e) => console.error("Save address", e));
    await prisma.customer
      .updateMany({ where: { id: customerId, phone: "" }, data: { phone: order.phone } })
      .catch(() => {});
  }

  // Meta Conversions API — same event_id as the browser Pixel on the order-confirmation page (deduplicated).
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://samyabysamishtha.com").replace(/\/$/, "");
  await sendMetaEvent({
    eventName: "Purchase",
    eventId: `purchase-${order.orderNumber}`,
    context: metaContext,
    eventSourceUrl: `${siteUrl}/checkout`,
    user: {
      email: order.email,
      phone: order.phone,
      name: order.customerName,
      city: order.city,
      state: order.state,
      zip: order.pincode,
    },
    customData: {
      currency: "INR",
      value: order.total / 100,
      content_type: "product",
      content_ids: order.items.map((i) => i.productId).filter(Boolean),
      contents: order.items.map((i) => ({ id: i.productId, quantity: i.quantity, item_price: i.price / 100 })),
      num_items: order.items.reduce((n, i) => n + i.quantity, 0),
      order_id: order.orderNumber,
    },
  }).catch(() => {});

  // Awaited (not fire-and-forget): Vercel stops the function once the response is sent.
  // Emails go one after another to stay under Resend's rate limit.
  await sendOrderNotificationEmail(emailPayload).catch((e) => console.error("Admin email", e));
  await sendCustomerOrderConfirmationEmail({ ...emailPayload, createdAt: order.createdAt }).catch((e) =>
    console.error("Customer email", e)
  );

  return order;
}

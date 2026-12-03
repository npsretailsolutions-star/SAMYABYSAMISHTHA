import type { Order } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { quoteOrder, createOrderRecord, type ShippingInfo, type CartItemInput } from "@/lib/orders";
import { sendAdminAlertEmail } from "@/lib/email";
import { formatINR } from "@/lib/format";
import type { CapiRequestContext } from "@/lib/metaCapi";

export type PendingPayload = {
  shipping: ShippingInfo;
  items: CartItemInput[];
  couponCode?: string;
  customerId?: string | null;
  amount?: number; // paise, as quoted when the Razorpay order was created
  welcomeEligible?: boolean; // subscriber discount status at checkout (no visitor cookies in a webhook)
  meta?: CapiRequestContext;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const STALE_MS = 2 * 60 * 1000;

export async function savePendingCheckout(razorpayOrderId: string, payload: PendingPayload) {
  await prisma.pendingCheckout.upsert({
    where: { razorpayOrderId },
    create: { razorpayOrderId, payload: JSON.stringify(payload) },
    update: {},
  });
}

/**
 * Creates the order for a paid Razorpay order exactly once — called by both the browser (verify) and the Razorpay
 * webhook. Whoever claims the pending checkout first creates the order; the other waits for it and returns it.
 */
export async function fulfilRazorpayPayment(
  razorpayOrderId: string,
  razorpayPaymentId: string,
  source: "browser" | "webhook"
): Promise<{ order?: Order; error?: string }> {
  const existing = await prisma.order.findFirst({ where: { razorpayOrderId } });
  if (existing) return { order: existing };

  const pending = await prisma.pendingCheckout.findUnique({ where: { razorpayOrderId } });
  if (!pending) return { error: "No checkout details found for this payment." };
  if (pending.status === "FAILED") return { error: pending.error || "Order could not be created." };

  const claim = await prisma.pendingCheckout.updateMany({
    where: {
      razorpayOrderId,
      OR: [{ status: "PENDING" }, { status: "PROCESSING", updatedAt: { lt: new Date(Date.now() - STALE_MS) } }],
    },
    data: { status: "PROCESSING", razorpayPaymentId },
  });

  if (claim.count === 0) {
    // The other path is creating it right now — wait for the order (up to ~15 s).
    for (let i = 0; i < 30; i++) {
      await sleep(500);
      const order = await prisma.order.findFirst({ where: { razorpayOrderId } });
      if (order) return { order };
    }
    return { error: "Your payment is received and your order is being created. Please check your email shortly." };
  }

  const p = JSON.parse(pending.payload) as PendingPayload;
  try {
    const quote = await quoteOrder(p.items, p.couponCode, "RAZORPAY", p.welcomeEligible ?? false);
    const order = await createOrderRecord(
      p.shipping,
      p.items,
      quote,
      {
        paymentMethod: "RAZORPAY",
        paymentStatus: "PAID",
        status: "CONFIRMED",
        razorpayOrderId,
        razorpayPaymentId,
      },
      p.customerId,
      p.meta
    );
    await prisma.pendingCheckout.update({
      where: { razorpayOrderId },
      data: { status: "DONE", orderNumber: order.orderNumber },
    });
    if (source === "webhook") console.log(`Razorpay webhook created order ${order.orderNumber}`);
    return { order };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await prisma.pendingCheckout.update({ where: { razorpayOrderId }, data: { status: "FAILED", error: message } });
    await sendAdminAlertEmail("Payment received but order NOT created", [
      "A customer paid online but the website could not create the order. Please contact them and ship or refund.",
      `Reason: ${message}`,
      `Customer: ${p.shipping.customerName}, ${p.shipping.phone}, ${p.shipping.email}`,
      `Address: ${p.shipping.address}, ${p.shipping.city}, ${p.shipping.state} ${p.shipping.pincode}`,
      `Amount: ${p.amount ? formatINR(p.amount) : "see Razorpay"}`,
      `Razorpay order: ${razorpayOrderId}, payment: ${razorpayPaymentId}`,
    ]).catch(() => {});
    return { error: `Payment received, but we couldn't create your order (${message}). We'll contact you shortly.` };
  }
}

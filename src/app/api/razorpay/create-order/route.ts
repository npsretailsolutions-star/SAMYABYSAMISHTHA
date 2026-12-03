import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { quoteOrder, OrderValidationError } from "@/lib/orders";
import { getRazorpay } from "@/lib/razorpay";
import { getCustomerSession } from "@/lib/auth";
import { currentRequestContext } from "@/lib/metaCapi";
import { isWelcomeEligible } from "@/lib/welcome";
import { savePendingCheckout } from "@/lib/razorpayFulfil";

const schema = z.object({
  couponCode: z.string().optional(),
  items: z
    .array(
      z.object({
        productId: z.string(),
        quantity: z.number().int().positive(),
        variantId: z.string().optional(),
        giftCharge: z.number().int().nonnegative().optional(),
        giftNote: z.string().optional(),
      })
    )
    .min(1),
  // Shipping details — saved so the order can be created even if the customer's browser closes after paying.
  customerName: z.string().min(2).optional(),
  email: z.string().email().optional(),
  phone: z.string().min(8).optional(),
  address: z.string().min(5).optional(),
  city: z.string().min(2).optional(),
  state: z.string().min(2).optional(),
  pincode: z.string().min(4).optional(),
  notes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const quote = await quoteOrder(parsed.data.items, parsed.data.couponCode, "RAZORPAY");

    if (quote.total < 100) {
      return NextResponse.json({ error: "Order total is too low to process." }, { status: 400 });
    }

    const razorpay = getRazorpay();
    const razorpayOrder = await razorpay.orders.create({
      amount: quote.total,
      currency: "INR",
      receipt: `rcpt_${Date.now()}`,
    });

    const d = parsed.data;
    if (d.customerName && d.email && d.phone && d.address && d.city && d.state && d.pincode) {
      await savePendingCheckout(razorpayOrder.id, {
        shipping: {
          customerName: d.customerName,
          email: d.email,
          phone: d.phone,
          address: d.address,
          city: d.city,
          state: d.state,
          pincode: d.pincode,
          notes: d.notes,
        },
        items: d.items,
        couponCode: d.couponCode,
        customerId: getCustomerSession()?.id ?? null,
        amount: quote.total,
        meta: currentRequestContext(),
        welcomeEligible: await isWelcomeEligible(),
      });
    }

    return NextResponse.json({
      razorpayOrderId: razorpayOrder.id,
      amount: quote.total,
      currency: "INR",
      keyId: process.env.RAZORPAY_KEY_ID,
      subtotal: quote.subtotal,
      discount: quote.discount,
      couponCode: quote.couponCode,
    });
  } catch (err) {
    if (err instanceof OrderValidationError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("Razorpay create-order failed", err);
    return NextResponse.json({ error: "Could not initiate payment. Please try again." }, { status: 500 });
  }
}

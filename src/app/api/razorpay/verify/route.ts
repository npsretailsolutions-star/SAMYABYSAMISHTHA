import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { currentRequestContext } from "@/lib/metaCapi";
import { isWelcomeEligible } from "@/lib/welcome";
import { fulfilRazorpayPayment, savePendingCheckout } from "@/lib/razorpayFulfil";
import { getCustomerSession } from "@/lib/auth";

export const maxDuration = 30;

const schema = z.object({
  razorpay_order_id: z.string(),
  razorpay_payment_id: z.string(),
  razorpay_signature: z.string(),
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
  customerName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(8),
  address: z.string().min(5),
  city: z.string().min(2),
  state: z.string().min(2),
  pincode: z.string().min(4),
  notes: z.string().optional(),
});

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid verification request" }, { status: 400 });
  }
  const data = parsed.data;

  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    return NextResponse.json({ error: "Payments are not configured" }, { status: 500 });
  }

  const expectedSignature = crypto
    .createHmac("sha256", keySecret)
    .update(`${data.razorpay_order_id}|${data.razorpay_payment_id}`)
    .digest("hex");

  if (expectedSignature !== data.razorpay_signature) {
    return NextResponse.json({ error: "Payment verification failed" }, { status: 400 });
  }

  // Save checkout details if create-order didn't (older page), then create the order exactly once
  // (the Razorpay webhook may be doing the same at this moment).
  await savePendingCheckout(data.razorpay_order_id, {
    shipping: {
      customerName: data.customerName,
      email: data.email,
      phone: data.phone,
      address: data.address,
      city: data.city,
      state: data.state,
      pincode: data.pincode,
      notes: data.notes,
    },
    items: data.items,
    couponCode: data.couponCode,
    customerId: getCustomerSession()?.id ?? null,
    meta: currentRequestContext(),
    welcomeEligible: await isWelcomeEligible(),
  });
  const result = await fulfilRazorpayPayment(data.razorpay_order_id, data.razorpay_payment_id, "browser");
  if (result.order) return NextResponse.json({ order: result.order }, { status: 201 });
  return NextResponse.json({ error: result.error }, { status: 500 });
}

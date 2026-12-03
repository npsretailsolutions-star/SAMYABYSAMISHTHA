import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { fulfilRazorpayPayment } from "@/lib/razorpayFulfil";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Razorpay webhook (Dashboard → Webhooks → URL https://samyabysamishtha.com/api/razorpay/webhook,
 * events: payment.captured + order.paid, secret = env RAZORPAY_WEBHOOK_SECRET).
 * Creates the order when the customer paid but their browser never reached /api/razorpay/verify.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook not configured" }, { status: 500 });

  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature") || "";
  const expected = crypto.createHmac("sha256", secret).update(raw).digest("hex");
  const valid =
    signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  if (!valid) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });

  const body = JSON.parse(raw) as {
    event?: string;
    payload?: {
      payment?: { entity?: { id?: string; order_id?: string; status?: string } };
      order?: { entity?: { id?: string } };
    };
  };
  if (body.event !== "payment.captured" && body.event !== "order.paid") {
    return NextResponse.json({ ok: true, ignored: body.event });
  }

  const payment = body.payload?.payment?.entity;
  const orderId = payment?.order_id || body.payload?.order?.entity?.id;
  if (!orderId || !payment?.id) return NextResponse.json({ ok: true, ignored: "no order id" });

  const result = await fulfilRazorpayPayment(orderId, payment.id, "webhook");
  // Always 200 for handled events: failures are emailed to the owner; retries wouldn't help.
  return NextResponse.json({ ok: !!result.order, orderNumber: result.order?.orderNumber, error: result.error });
}

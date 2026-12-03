import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { processAbandonedCarts } from "@/lib/abandonedCart";

const schema = z.object({
  path: z.string().min(1).max(500),
  referrer: z.string().max(500).optional(),
  eventType: z
    .enum([
      "pageview",
      "add_to_cart",
      "checkout_view",
      "checkout_submit",
      "payment_open",
      "payment_cancelled",
      "payment_failed",
      "checkout_error",
      "order_placed",
    ])
    .optional(),
  meta: z.string().max(300).optional(),
});

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const country = req.headers.get("x-vercel-ip-country") || null;
  const region = req.headers.get("x-vercel-ip-country-region") || null;
  const city = req.headers.get("x-vercel-ip-city")
    ? decodeURIComponent(req.headers.get("x-vercel-ip-city")!)
    : null;

  await prisma.pageView.create({
    data: {
      path: parsed.data.path,
      referrer: parsed.data.referrer || null,
      eventType: parsed.data.eventType || "pageview",
      meta: parsed.data.meta || null,
      country,
      region,
      city,
    },
  });

  // Piggy-back on site traffic to send due abandoned-cart reminders (throttled inside; never breaks tracking).
  await processAbandonedCarts().catch((e) => console.error("abandoned carts", e));

  return NextResponse.json({ ok: true });
}

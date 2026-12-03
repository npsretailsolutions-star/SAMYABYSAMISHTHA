"use client";

/** Checkout funnel steps, stored as PageView events and shown in Admin → Traffic → "Checkout Funnel". */
export type FunnelStep =
  | "checkout_view"
  | "checkout_submit"
  | "payment_open"
  | "payment_cancelled"
  | "payment_failed"
  | "checkout_error"
  | "order_placed";

export function trackFunnel(step: FunnelStep, meta?: string) {
  try {
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: "/checkout", eventType: step, meta: meta?.slice(0, 300) }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // ignore
  }
}

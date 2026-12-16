"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { useCustomer } from "@/components/CustomerProvider";
import { useOffers } from "@/components/OffersProvider";
import QuickSignIn from "@/components/QuickSignIn";

const DISMISS_KEY = "sbs_signup_popup_closed";
const DISMISS_DAYS = 7;

/**
 * "New here?" popup for visitors who aren't logged in: Continue with Google, and a login link below. Needs GOOGLE_CLIENT_ID.
 * Not shown on account/checkout pages, when the subscriber-discount popup is running, or for 7 days after closing.
 */
export default function SignUpPopup({ googleEnabled }: { googleEnabled: boolean }) {
  const { customer, loading } = useCustomer();
  const { offers } = useOffers();
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);

  const welcomeOfferRunning = offers.some((o) => o.kind === "PERCENT" && o.requiresSubscriber && o.percent > 0);
  const blockedPage = /^\/(account|checkout|order-confirmation|cart)/.test(pathname || "");

  useEffect(() => {
    if (!googleEnabled || loading || customer || blockedPage) return;
    try {
      const closed = Number(localStorage.getItem(DISMISS_KEY) || 0);
      if (closed && Date.now() - closed < DISMISS_DAYS * 86400000) return;
      // Give way only when the subscriber-discount popup will really show this visit (same checks as
      // WelcomePopup: not already subscribed, not already shown this session).
      const welcomeWillShow =
        welcomeOfferRunning &&
        !localStorage.getItem("sbs_welcome_subscribed") &&
        !sessionStorage.getItem("sbs_welcome_popup_shown");
      if (welcomeWillShow) return;
    } catch {
      // ignore
    }
    const t = setTimeout(() => setVisible(true), 4000);
    return () => clearTimeout(t);
  }, [googleEnabled, loading, customer, welcomeOfferRunning, blockedPage]);

  const close = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
  };

  if (!visible || customer) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 p-4" onClick={close}>
      <div
        className="relative w-full max-w-sm rounded-3xl bg-brand-cream p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button onClick={close} aria-label="Close" className="absolute right-4 top-4 text-brand-teal/50 hover:text-brand-teal">
          <X size={20} />
        </button>

        <p className="eyebrow mb-1">Welcome to Samya By Samishtha</p>
        <h2 className="font-serif text-xl font-semibold text-brand-teal">New here? ✨</h2>
        <p className="mt-1 mb-5 text-sm text-brand-teal/70">
          Sign up in one tap with Google — faster checkout and easy order tracking.
        </p>

        <QuickSignIn googleEnabled={googleEnabled} redirect={pathname || "/"} />

        <div className="mt-5 border-t border-brand-teal/10 pt-4 text-center text-sm text-brand-teal/70">
          Already have an account?{" "}
          <Link
            href={`/account/login?redirect=${encodeURIComponent(pathname || "/")}`}
            onClick={close}
            className="font-semibold text-brand-gold-dark hover:underline"
          >
            Login
          </Link>
        </div>
        <button onClick={close} className="mt-3 w-full text-xs text-brand-teal/50 hover:text-brand-teal">
          Maybe later
        </button>
      </div>
    </div>
  );
}

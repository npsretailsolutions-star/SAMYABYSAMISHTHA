"use client";

import { useState } from "react";

/** "Continue with Google" + "Email me a login link" — used by the welcome sign-up popup and the login page. */
export default function QuickSignIn({ googleEnabled, redirect = "/" }: { googleEnabled: boolean; redirect?: string }) {
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  const sendLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus("sending");
    const res = await fetch("/api/customer/magic-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, redirect }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not send the link. Please try again.");
      setStatus("idle");
      return;
    }
    setStatus("sent");
  };

  if (status === "sent") {
    return (
      <div className="rounded-2xl bg-emerald-50 px-4 py-4 text-center text-sm text-emerald-800">
        <p className="font-semibold">Check your inbox ✉️</p>
        <p className="mt-1">
          We&apos;ve sent a login link to <span className="font-medium">{email}</span>. Tap it to log in — no password
          needed. (Check spam too.)
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {googleEnabled && (
        <>
          <a
            href={`/api/auth/google?redirect=${encodeURIComponent(redirect)}`}
            className="flex w-full items-center justify-center gap-3 rounded-full border border-brand-teal/20 bg-white px-4 py-2.5 text-sm font-medium text-brand-teal hover:bg-brand-teal/5"
          >
            <GoogleIcon />
            Continue with Google
          </a>
          <div className="flex items-center gap-3 text-xs text-brand-teal/50">
            <span className="h-px flex-1 bg-brand-teal/15" />
            or
            <span className="h-px flex-1 bg-brand-teal/15" />
          </div>
        </>
      )}
      <form onSubmit={sendLink} className="space-y-2">
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter your email"
          className="w-full rounded-full border border-brand-teal/20 bg-white px-4 py-2.5 text-sm text-brand-teal outline-none focus:border-brand-gold"
        />
        {error && <p className="text-xs text-red-600">{error}</p>}
        <button type="submit" disabled={status === "sending"} className="btn-gold w-full">
          {status === "sending" ? "Sending..." : "Email me a login link"}
        </button>
      </form>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 38.2 44 33 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

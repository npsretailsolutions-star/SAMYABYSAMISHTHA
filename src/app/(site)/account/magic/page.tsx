"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCustomer } from "@/components/CustomerProvider";

export default function MagicLoginPage() {
  return (
    <Suspense fallback={null}>
      <MagicLogin />
    </Suspense>
  );
}

// Landing page of the "login link" email: exchanges the one-time token for a login session.
function MagicLogin() {
  const params = useSearchParams();
  const router = useRouter();
  const { refresh } = useCustomer();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = params.get("token");
    if (!token) {
      setError("This login link is not valid.");
      return;
    }
    fetch("/api/customer/magic-link/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Could not log you in.");
        await refresh();
        router.replace(d.redirect || "/");
      })
      .catch((e: Error) => setError(e.message));
  }, [params, refresh, router]);

  return (
    <div className="container-px mx-auto section-y max-w-md text-center">
      {error ? (
        <>
          <h1 className="font-serif text-2xl font-semibold text-brand-teal mb-3">Link not working</h1>
          <p className="text-sm text-brand-teal/70 mb-6">{error}</p>
          <Link href="/account/login" className="btn-gold">
            Go to Login
          </Link>
        </>
      ) : (
        <p className="text-brand-teal/70">Logging you in…</p>
      )}
    </div>
  );
}

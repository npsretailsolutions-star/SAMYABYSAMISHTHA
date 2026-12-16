"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/CartProvider";
import { saveCartSnapshot } from "@/lib/cartSnapshot";
import { useCustomer } from "@/components/CustomerProvider";
import { formatINR, formatGiftNote } from "@/lib/format";
import {
  COD_CHARGE,
} from "@/lib/constants";
import { trackWithServer } from "@/lib/metaPixel";
import { trackFunnel } from "@/lib/funnel";
import { computeAutoPricing } from "@/lib/offers";
import { useOffers } from "@/components/OffersProvider";

declare global {
  interface Window {
    Razorpay: new (options: Record<string, unknown>) => {
      open: () => void;
      on: (event: string, handler: (response: unknown) => void) => void;
    };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function CheckoutPage() {
  const { items, subtotal, giftTotal, clearCart, closeCart } = useCart();
  const { customer } = useCustomer();
  const router = useRouter();

  const pixelSent = useRef(false);
  useEffect(() => {
    if (pixelSent.current || items.length === 0) return;
    pixelSent.current = true;
    trackFunnel("checkout_view", `${items.length} items, ${formatINR(subtotal)}`);
    trackWithServer("InitiateCheckout", {
      content_ids: items.map((i) => i.productId),
      content_type: "product",
      num_items: items.reduce((n, i) => n + i.quantity, 0),
      value: subtotal / 100,
      currency: "INR",
    });
  }, [items, subtotal]);

  useEffect(() => {
    closeCart();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [form, setForm] = useState({
    customerName: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    state: "",
    pincode: "",
    notes: "",
  });

  // Prefill from the logged-in customer's saved profile — still fully editable.
  useEffect(() => {
    if (!customer) return;
    setForm((f) => ({
      ...f,
      customerName: f.customerName || customer.name,
      email: f.email || customer.email,
      phone: f.phone || customer.phone,
      address: f.address || customer.address || "",
      city: f.city || customer.city || "",
      state: f.state || customer.state || "",
      pincode: f.pincode || customer.pincode || "",
    }));
  }, [customer]);
  // Logged-in customer's saved addresses (My Account → Addresses) to pick from.
  const [savedAddresses, setSavedAddresses] = useState<
    { id: string; label: string; name: string; phone: string; address: string; city: string; state: string; pincode: string; isDefault: boolean }[]
  >([]);
  useEffect(() => {
    if (!customer) return;
    fetch("/api/customer/addresses")
      .then((r) => (r.ok ? r.json() : { addresses: [] }))
      .then((d) => setSavedAddresses(d.addresses || []))
      .catch(() => {});
  }, [customer]);
  const pickSavedAddress = (a: (typeof savedAddresses)[number]) =>
    setForm((f) => ({ ...f, customerName: a.name, phone: a.phone, address: a.address, city: a.city, state: a.state, pincode: a.pincode }));

  const [paymentMethod, setPaymentMethod] = useState<"COD" | "RAZORPAY">("RAZORPAY");
  const [submitting, setSubmitting] = useState(false);
  const [error, setErrorState] = useState<string | null>(null);
  const setError = (msg: string | null) => {
    setErrorState(msg);
    if (msg) trackFunnel("checkout_error", msg);
  };

  const hasGiftItem = items.some((i) => i.isGiftItem);

  // Gifting / bouquet / hamper items are prepaid-only — force online payment.
  useEffect(() => {
    if (hasGiftItem) setPaymentMethod("RAZORPAY");
  }, [hasGiftItem]);

  const [couponInput, setCouponInput] = useState("");
  const [applying, setApplying] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);

  const { offers, welcomeEligible } = useOffers();
  const pricing = computeAutoPricing(
    items.map((i) => ({
      price: i.price,
      quantity: i.quantity,
      categorySlug: i.categorySlug,
      categoryName: i.categoryName,
      sku: i.sku,
    })),
    subtotal,
    offers,
    welcomeEligible
  );
  const autoDiscount = pricing.percentDiscount;
  const baseDiscount = Math.max(appliedCoupon?.discount ?? 0, autoDiscount);
  const discountLabel =
    appliedCoupon && appliedCoupon.discount > autoDiscount
      ? `${appliedCoupon.code} applied`
      : pricing.percentOffer?.label;
  const prepaidDiscount = paymentMethod === "RAZORPAY" ? pricing.prepaidDiscount : 0;
  const codCharge = paymentMethod === "COD" ? COD_CHARGE : 0;
  const discount = pricing.bundleDiscount + baseDiscount + prepaidDiscount;
  const total = subtotal - discount + codCharge + giftTotal;
  // What paying online saves vs COD (prepaid % offer + the COD handling charge), shown to nudge prepaid.
  const onlineSaving = pricing.prepaidDiscount + (hasGiftItem ? 0 : COD_CHARGE);

  const applyCoupon = async () => {
    if (!couponInput.trim()) return;
    setApplying(true);
    setCouponError(null);
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: couponInput.trim(), subtotal }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCouponError(data.error || "Invalid coupon code");
        setAppliedCoupon(null);
        setApplying(false);
        return;
      }
      setAppliedCoupon({ code: data.code, discount: data.discount });
    } catch {
      setCouponError("Could not validate coupon. Please try again.");
    }
    setApplying(false);
  };

  const removeCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponError(null);
  };

  // Pincode → autofill City/State (India Post). When the customer types a pincode it overwrites City/State
  // (pincode is what the courier uses); a pincode prefilled from their saved profile only fills empty boxes.
  const [pinNote, setPinNote] = useState<string | null>(null);
  const [pinInvalid, setPinInvalid] = useState(false);
  const pinTypedByUser = useRef(false);
  const autoFilled = useRef<{ city: string; state: string } | null>(null);
  useEffect(() => {
    const pin = form.pincode.trim();
    setPinNote(null);
    setPinInvalid(false);
    if (!pin) return;
    // Clear City/State we filled for a previous pincode, so a wrong pincode doesn't keep the old place.
    const clearAuto = () => {
      const prev = autoFilled.current;
      if (!prev) return;
      autoFilled.current = null;
      setForm((f) => ({
        ...f,
        city: f.city === prev.city ? "" : f.city,
        state: f.state === prev.state ? "" : f.state,
      }));
    };
    if (!/^[1-9][0-9]{5}$/.test(pin)) {
      clearAuto();
      if (pin.length >= 6) setPinInvalid(true);
      return;
    }
    const overwrite = pinTypedByUser.current;
    let cancelled = false;
    fetch(`/api/pincode/${pin}`)
      .then((r) => r.json())
      .then((d: { found?: boolean; invalid?: boolean; city?: string; state?: string }) => {
        if (cancelled) return;
        if (!d.found || !d.city || !d.state) {
          clearAuto();
          if (d.invalid) setPinInvalid(true); // lookup service down -> don't block, customer fills by hand
          return;
        }
        autoFilled.current = { city: d.city, state: d.state };
        const city = d.city;
        const state = d.state;
        setForm((f) => ({
          ...f,
          city: overwrite || !f.city.trim() ? city : f.city,
          state: overwrite || !f.state.trim() ? state : f.state,
        }));
        setPinNote(`📍 ${city}, ${state}`);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [form.pincode]);

  // Abandoned-cart: once a valid email is typed, save the cart + contact (debounced) so we can remind them.
  useEffect(() => {
    if (items.length === 0 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return;
    const t = setTimeout(
      () =>
        saveCartSnapshot(items, {
          email: form.email.trim(),
          name: form.customerName.trim() || undefined,
          phone: form.phone.trim() || undefined,
          city: form.city.trim() || undefined,
        }),
      1500
    );
    return () => clearTimeout(t);
  }, [items, form.email, form.customerName, form.phone, form.city]);

  const onChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    if (e.target.name === "pincode") pinTypedByUser.current = true;
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  };

  const cartItems = items.map((i) => ({
    productId: i.productId,
    quantity: i.quantity,
    variantId: i.variantId || undefined,
    giftCharge: i.giftCharge || undefined,
    giftNote: formatGiftNote(i.giftWrap),
    isGiftItem: i.isGiftItem || undefined,
  }));

  const payWithCOD = async () => {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        couponCode: appliedCoupon?.code,
        items: cartItems,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Something went wrong. Please try again.");
      setSubmitting(false);
      return;
    }
    trackFunnel("order_placed", "COD");
    clearCart();
    router.push(`/order-confirmation/${data.order.orderNumber}`);
  };

  const payWithRazorpay = async () => {
    const scriptLoaded = await loadRazorpayScript();
    if (!scriptLoaded) {
      setError("Could not load payment gateway. Please check your connection and try again.");
      setSubmitting(false);
      return;
    }

    const createRes = await fetch("/api/razorpay/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // Shipping details go along so the order is created even if this tab closes right after paying.
      body: JSON.stringify({ ...form, couponCode: appliedCoupon?.code, items: cartItems }),
    });
    const createData = await createRes.json();
    if (!createRes.ok) {
      setError(createData.error || "Could not initiate payment.");
      setSubmitting(false);
      return;
    }

    let paymentFailed = false;
    const razorpay = new window.Razorpay({
      key: createData.keyId,
      amount: createData.amount,
      currency: createData.currency,
      order_id: createData.razorpayOrderId,
      name: "Samya By Samishtha",
      description: "Order Payment",
      image: "/images/logo.svg",
      prefill: {
        name: form.customerName,
        email: form.email,
        contact: form.phone,
      },
      theme: { color: "#0b3d3a" },
      handler: async (response: unknown) => {
        const r = response as {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        };
        const verifyRes = await fetch("/api/razorpay/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...r,
            ...form,
            couponCode: appliedCoupon?.code,
            items: cartItems,
          }),
        });
        const verifyData = await verifyRes.json();
        if (!verifyRes.ok) {
          setError(verifyData.error || "Payment verification failed. Please contact support.");
          setSubmitting(false);
          return;
        }
        trackFunnel("order_placed", "Online");
        clearCart();
        router.push(`/order-confirmation/${verifyData.order.orderNumber}`);
      },
      modal: {
        ondismiss: () => {
          if (paymentFailed) return; // failure message already shown
          trackFunnel("payment_cancelled");
          setErrorState(
            "Payment was not completed. You can try again, or choose Cash on Delivery below."
          );
          setSubmitting(false);
        },
      },
    });

    razorpay.on("payment.failed", (resp: unknown) => {
      paymentFailed = true;
      const reason = (resp as { error?: { description?: string; reason?: string } })?.error;
      trackFunnel("payment_failed", reason?.description || reason?.reason || "unknown");
      setErrorState("Payment failed. Please try again or choose Cash on Delivery.");
      setSubmitting(false);
    });

    trackFunnel("payment_open");
    razorpay.open();
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;
    if (pinInvalid) {
      setError("Please enter a valid 6-digit pincode.");
      return;
    }
    trackFunnel("checkout_submit", paymentMethod === "COD" ? "COD" : "Online");
    setSubmitting(true);
    setError(null);
    try {
      if (paymentMethod === "COD") {
        await payWithCOD();
      } else {
        await payWithRazorpay();
      }
    } catch {
      setError("Network error. Please try again.");
      setSubmitting(false);
    }
  };

  if (items.length === 0) {
    return (
      <div className="container-px mx-auto section-y text-center">
        <h1 className="font-serif text-2xl font-semibold text-brand-teal mb-3">
          Your bag is empty
        </h1>
        <Link href="/shop" className="btn-gold">
          Shop Now
        </Link>
      </div>
    );
  }

  return (
    <div className="container-px mx-auto section-y">
      <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-brand-teal mb-8">
        Checkout
      </h1>

      <div className="grid gap-10 lg:grid-cols-3">
        <form onSubmit={onSubmit} className="lg:col-span-2 space-y-5">
          <div className="rounded-2xl bg-white p-6 shadow-card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-lg font-semibold text-brand-teal">
                Shipping Details
              </h2>
              {!customer && (
                <Link
                  href="/account/login?redirect=/checkout"
                  className="text-xs font-medium text-brand-gold-dark hover:underline"
                >
                  Login to autofill
                </Link>
              )}
            </div>
            {savedAddresses.length > 1 && (
              <div>
                <p className="mb-2 text-xs font-medium text-brand-teal/70">Deliver to a saved address</p>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {savedAddresses.map((a) => {
                    const active =
                      form.address === a.address && form.pincode === a.pincode && form.customerName === a.name;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => pickSavedAddress(a)}
                        className={`min-w-[180px] shrink-0 rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                          active ? "border-brand-gold bg-brand-gold/10" : "border-brand-teal/15 hover:border-brand-gold/60"
                        }`}
                      >
                        <span className="font-semibold text-brand-teal">{a.label}</span>
                        {a.isDefault && <span className="ml-1 text-brand-gold-dark">· Default</span>}
                        <span className="mt-0.5 block text-brand-teal/70 line-clamp-2">
                          {a.address}, {a.city} – {a.pincode}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full Name" name="customerName" value={form.customerName} onChange={onChange} required />
              <Field label="Phone" name="phone" value={form.phone} onChange={onChange} required type="tel" />
            </div>
            <Field label="Email" name="email" value={form.email} onChange={onChange} required type="email" />
            <Field label="Address" name="address" value={form.address} onChange={onChange} required />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Pincode" name="pincode" value={form.pincode} onChange={onChange} required type="tel" />
              <Field label="City" name="city" value={form.city} onChange={onChange} required />
              <Field label="State" name="state" value={form.state} onChange={onChange} required />
            </div>
            {pinInvalid ? (
              <p className="-mt-2 text-xs font-medium text-red-600">
                ❌ Invalid pincode — please check and enter the correct 6-digit pincode.
              </p>
            ) : (
              pinNote && <p className="-mt-2 text-xs text-emerald-700">{pinNote}</p>
            )}
            <div>
              <label className="block text-sm font-medium text-brand-teal mb-1">
                Order Notes (optional)
              </label>
              <textarea
                name="notes"
                value={form.notes}
                onChange={onChange}
                rows={3}
                className="w-full rounded-xl border border-brand-teal/20 px-4 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-brand-gold"
              />
            </div>
          </div>

          <div className="rounded-2xl bg-white p-6 shadow-card space-y-3">
            <h2 className="font-serif text-lg font-semibold text-brand-teal mb-1">
              Payment Method
            </h2>
            <label
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 cursor-pointer transition-colors ${
                paymentMethod === "RAZORPAY"
                  ? "border-brand-gold/60 bg-brand-gold/5"
                  : "border-brand-teal/15"
              }`}
            >
              <input
                type="radio"
                name="paymentMethod"
                checked={paymentMethod === "RAZORPAY"}
                onChange={() => setPaymentMethod("RAZORPAY")}
                className="accent-brand-gold"
              />
              <div>
                <p className="text-sm font-medium text-brand-teal">
                  Pay Online — Cards, UPI, Netbanking
                </p>
                <p className="text-xs text-emerald-700 font-medium">
                  {onlineSaving > 0
                    ? `Save ${formatINR(onlineSaving)} — ${pricing.prepaidOffer ? `extra ${pricing.prepaidOffer.percent}% off` : ""}${
                        pricing.prepaidOffer && !hasGiftItem ? " + " : ""
                      }${!hasGiftItem ? "no COD charge" : ""}. `
                    : ""}
                  Secure payment powered by Razorpay.
                </p>
              </div>
            </label>
            {hasGiftItem ? (
              <p className="rounded-xl bg-brand-teal/5 px-4 py-3 text-xs text-brand-teal/60">
                Cash on Delivery isn&apos;t available for Gifting / bouquet / hamper items — these
                ship prepaid only.
              </p>
            ) : (
              <label
                className={`flex items-center gap-3 rounded-xl border px-4 py-3 cursor-pointer transition-colors ${
                  paymentMethod === "COD"
                    ? "border-brand-gold/60 bg-brand-gold/5"
                    : "border-brand-teal/15"
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === "COD"}
                  onChange={() => setPaymentMethod("COD")}
                  className="accent-brand-gold"
                />
                <div>
                  <p className="text-sm font-medium text-brand-teal">Cash on Delivery</p>
                  <p className="text-xs text-brand-teal/60">
                    Pay when your order arrives at your doorstep. ₹{COD_CHARGE / 100} extra handling
                    charge applies.
                  </p>
                </div>
              </label>
            )}
          </div>

          {paymentMethod === "COD" && onlineSaving > 0 && (
            <button
              type="button"
              onClick={() => setPaymentMethod("RAZORPAY")}
              className="w-full rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-left text-sm text-emerald-800"
            >
              💡 Pay online instead and <span className="font-semibold">save {formatINR(onlineSaving)}</span> on
              this order. <span className="underline">Switch to online payment</span>
            </button>
          )}

          {error && (
            <p className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{error}</p>
          )}

          <button type="submit" disabled={submitting} className="btn-gold w-full">
            {submitting
              ? "Processing..."
              : paymentMethod === "RAZORPAY"
                ? `Pay ${formatINR(total)}`
                : `Place Order · ${formatINR(total)}`}
          </button>
        </form>

        <div className="rounded-2xl bg-white p-6 shadow-card h-fit sticky top-24">
          <h2 className="font-serif text-lg font-semibold text-brand-teal mb-4">
            Order Summary
          </h2>
          <div className="space-y-3 max-h-64 overflow-y-auto mb-4">
            {items.map((item) => (
              <div key={item.productId} className="flex gap-3">
                <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-brand-teal/5">
                  <Image src={item.image} alt={item.name} fill className="object-cover" />
                </div>
                <div className="flex flex-1 items-center justify-between">
                  <span className="text-sm text-brand-teal line-clamp-2">
                    {item.name} × {item.quantity}
                    {formatGiftNote(item.giftWrap) && (
                      <span className="block text-xs text-brand-gold-dark">
                        🎁 {formatGiftNote(item.giftWrap)}
                      </span>
                    )}
                    {item.isGiftItem && (
                      <span className="block text-[11px] text-brand-teal/40">
                        Not eligible for return
                      </span>
                    )}
                  </span>
                  <span className="text-sm font-medium text-brand-teal whitespace-nowrap ml-2">
                    {formatINR(item.price * item.quantity + (item.giftCharge || 0))}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="mb-4">
            {appliedCoupon ? (
              <div className="flex items-center justify-between rounded-full border border-emerald-300 bg-emerald-50 px-4 py-2 text-sm">
                <span className="font-medium text-emerald-700">
                  {appliedCoupon.code} applied
                </span>
                <button
                  type="button"
                  onClick={removeCoupon}
                  className="text-xs font-medium text-emerald-700 underline"
                >
                  Remove
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Coupon code"
                  value={couponInput}
                  onChange={(e) => setCouponInput(e.target.value)}
                  className="flex-1 rounded-full border border-brand-teal/20 px-4 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-brand-gold"
                />
                <button
                  type="button"
                  onClick={applyCoupon}
                  disabled={applying}
                  className="btn-outline !py-2 !px-5 text-xs"
                >
                  {applying ? "..." : "Apply"}
                </button>
              </div>
            )}
            {couponError && <p className="mt-2 text-xs text-red-600">{couponError}</p>}
          </div>

          <div className="space-y-2 border-t border-brand-teal/10 pt-4 text-sm">
            <div className="flex items-center justify-between text-brand-teal/70">
              <span>Subtotal</span>
              <span>{formatINR(subtotal)}</span>
            </div>
            {pricing.appliedBundles.map((b) => (
              <div key={b.offerId} className="flex items-center justify-between text-emerald-700">
                <span>
                  {b.label}
                  {b.bundles > 1 && ` (×${b.bundles})`}
                </span>
                <span>-{formatINR(b.discount)}</span>
              </div>
            ))}
            {baseDiscount > 0 && (
              <div className="flex items-center justify-between text-emerald-700">
                <span>{discountLabel}</span>
                <span>-{formatINR(baseDiscount)}</span>
              </div>
            )}
            {prepaidDiscount > 0 && (
              <div className="flex items-center justify-between text-emerald-700">
                <span>{pricing.prepaidOffer?.label || "Prepaid Discount"}</span>
                <span>-{formatINR(prepaidDiscount)}</span>
              </div>
            )}
            {codCharge > 0 && (
              <div className="flex items-center justify-between text-brand-teal/70">
                <span>COD Charges</span>
                <span>+{formatINR(codCharge)}</span>
              </div>
            )}
            {giftTotal > 0 && (
              <div className="flex items-center justify-between text-brand-teal/70">
                <span>Gift Wrapping</span>
                <span>+{formatINR(giftTotal)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-brand-teal/70">
              <span>Shipping</span>
              <span className="text-emerald-700 font-medium">Free</span>
            </div>
            <div className="flex items-center justify-between border-t border-brand-teal/10 pt-3 text-base font-semibold text-brand-teal">
              <span>Total</span>
              <span>{formatINR(total)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({
  label,
  name,
  value,
  onChange,
  required,
  type = "text",
}: {
  label: string;
  name: string;
  value: string;
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  required?: boolean;
  type?: string;
}) {
  return (
    <div>
      <label className="block text-sm font-medium text-brand-teal mb-1">{label}</label>
      <input
        type={type}
        name={name}
        value={value}
        onChange={onChange}
        required={required}
        className="w-full rounded-xl border border-brand-teal/20 px-4 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-brand-gold"
      />
    </div>
  );
}

"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Package, LogOut, User, MapPin, Plus, Pencil, Trash2, Star } from "lucide-react";
import { useCustomer } from "@/components/CustomerProvider";
import { formatINR } from "@/lib/format";
import { statusLabel } from "@/lib/orderStatus";

type OrderSummary = {
  id: string;
  orderNumber: string;
  status: string;
  paymentMethod: string;
  paymentStatus: string;
  total: number;
  createdAt: string;
  trackingNumber?: string | null;
  courierPartner?: string | null;
  items: { name: string; quantity: number; image: string | null; variantLabel?: string | null }[];
};

export type SavedAddress = {
  id: string;
  label: string;
  name: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
};

const STATUS_STYLES: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-700",
  CONFIRMED: "bg-blue-100 text-blue-700",
  SHIPPED: "bg-purple-100 text-purple-700",
  IN_TRANSIT: "bg-purple-100 text-purple-700",
  OUT_FOR_DELIVERY: "bg-purple-100 text-purple-700",
  DELIVERED: "bg-emerald-100 text-emerald-700",
  CANCELLED: "bg-red-100 text-red-700",
  RETURNED_CUSTOMER: "bg-orange-100 text-orange-700",
  RETURNED_COURIER: "bg-orange-100 text-orange-700",
};

const TABS = [
  { key: "orders", label: "My Orders", icon: Package },
  { key: "addresses", label: "My Addresses", icon: MapPin },
  { key: "profile", label: "My Profile", icon: User },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const inputCls =
  "w-full rounded-xl border border-brand-teal/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-1 focus:ring-brand-gold";

export default function AccountPage() {
  return (
    <Suspense fallback={null}>
      <Account />
    </Suspense>
  );
}

function Account() {
  const router = useRouter();
  const params = useSearchParams();
  const { customer, loading, logout } = useCustomer();
  const tabParam = params.get("tab");
  const tab: TabKey = TABS.some((t) => t.key === tabParam) ? (tabParam as TabKey) : "orders";

  useEffect(() => {
    if (!loading && !customer) router.push("/account/login?redirect=/account");
  }, [loading, customer, router]);

  const onLogout = async () => {
    await logout();
    router.push("/");
  };

  if (loading || !customer) {
    return <div className="container-px mx-auto section-y text-center text-brand-teal/60">Loading...</div>;
  }

  return (
    <div className="container-px mx-auto section-y">
      <div className="flex items-center justify-between mb-6">
        <div>
          <span className="eyebrow">My Account</span>
          <h1 className="mt-2 font-serif text-2xl sm:text-3xl font-semibold text-brand-teal">
            Hi, {customer.name.split(" ")[0]}
          </h1>
        </div>
        <button
          onClick={onLogout}
          className="flex items-center gap-1.5 text-sm font-medium text-brand-teal/60 hover:text-red-600"
        >
          <LogOut size={15} /> Logout
        </button>
      </div>

      <div className="grid gap-6 lg:grid-cols-4">
        <nav className="grid grid-cols-3 gap-2 lg:flex lg:flex-col">
          {TABS.map(({ key, label, icon: Icon }) => (
            <Link
              key={key}
              href={`/account?tab=${key}`}
              scroll={false}
              className={`flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-3 text-xs font-medium transition-colors sm:text-sm lg:flex-row lg:justify-start lg:gap-2 lg:px-4 ${
                tab === key ? "bg-brand-teal text-brand-cream" : "bg-white text-brand-teal shadow-card hover:bg-brand-teal/5"
              }`}
            >
              <Icon size={16} />
              <span className="lg:hidden">{label.replace("My ", "")}</span>
              <span className="hidden lg:inline">{label}</span>
            </Link>
          ))}
        </nav>

        <div className="lg:col-span-3">
          {tab === "orders" && <OrdersTab />}
          {tab === "addresses" && <AddressesTab />}
          {tab === "profile" && <ProfileTab />}
        </div>
      </div>
    </div>
  );
}

/* ---------------- Orders ---------------- */

function OrdersTab() {
  const [orders, setOrders] = useState<OrderSummary[] | null>(null);
  useEffect(() => {
    fetch("/api/customer/orders")
      .then((r) => r.json())
      .then((d) => setOrders(d.orders || []))
      .catch(() => setOrders([]));
  }, []);

  if (orders === null) return <p className="text-sm text-brand-teal/60">Loading orders...</p>;
  if (orders.length === 0) {
    return (
      <div className="rounded-2xl bg-white p-8 text-center shadow-card">
        <Package size={32} className="mx-auto text-brand-teal/30 mb-3" />
        <p className="text-sm text-brand-teal/60 mb-4">You haven&apos;t placed any orders yet.</p>
        <Link href="/shop" className="btn-gold">
          Start Shopping
        </Link>
      </div>
    );
  }
  return (
    <div className="space-y-4">
      {orders.map((o) => (
        <div key={o.id} className="rounded-2xl bg-white p-5 shadow-card">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
            <div>
              <p className="font-medium text-brand-teal">{o.orderNumber}</p>
              <p className="text-xs text-brand-teal/60">
                {new Date(o.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
                {" · "}
                {o.paymentMethod === "COD" ? "Cash on Delivery" : "Paid Online"}
              </p>
            </div>
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${STATUS_STYLES[o.status] || "bg-brand-teal/10 text-brand-teal"}`}>
              {statusLabel(o.status)}
            </span>
          </div>
          <div className="space-y-2">
            {o.items.map((i, n) => (
              <div key={n} className="flex items-center gap-3">
                <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-brand-teal/5">
                  {i.image && <Image src={i.image} alt={i.name} fill className="object-cover" sizes="48px" />}
                </div>
                <p className="text-sm text-brand-teal">
                  {i.name}
                  {i.variantLabel ? <span className="text-brand-teal/60"> · {i.variantLabel}</span> : null}
                  <span className="text-brand-teal/60"> × {i.quantity}</span>
                </p>
              </div>
            ))}
          </div>
          {o.trackingNumber && (
            <p className="mt-3 text-xs text-brand-teal/70">
              Shipped{o.courierPartner ? ` via ${o.courierPartner}` : ""} · Tracking ID:{" "}
              <span className="font-medium">{o.trackingNumber}</span>
            </p>
          )}
          <div className="mt-4 flex items-center justify-between border-t border-brand-teal/10 pt-3">
            <span className="text-sm font-semibold text-brand-teal">{formatINR(o.total)}</span>
            <Link href={`/order-confirmation/${o.orderNumber}`} className="text-sm font-medium text-brand-gold-dark hover:underline">
              View details →
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------------- Addresses ---------------- */

const EMPTY_ADDR = { label: "Home", name: "", phone: "", address: "", city: "", state: "", pincode: "" };

function AddressesTab() {
  const { customer, refresh } = useCustomer();
  const [list, setList] = useState<SavedAddress[] | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [form, setForm] = useState(EMPTY_ADDR);
  const [makeDefault, setMakeDefault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    fetch("/api/customer/addresses")
      .then((r) => r.json())
      .then((d) => setList(d.addresses || []))
      .catch(() => setList([]));
  }, []);
  useEffect(load, [load]);

  const startNew = () => {
    setForm({ ...EMPTY_ADDR, name: customer?.name || "", phone: customer?.phone || "" });
    setMakeDefault(false);
    setError(null);
    setEditing("new");
  };
  const startEdit = (a: SavedAddress) => {
    setForm({ label: a.label, name: a.name, phone: a.phone, address: a.address, city: a.city, state: a.state, pincode: a.pincode });
    setMakeDefault(a.isDefault);
    setError(null);
    setEditing(a.id);
  };

  // Pincode → city/state (same India Post lookup as checkout).
  useEffect(() => {
    if (!editing || !/^[1-9][0-9]{5}$/.test(form.pincode)) return;
    let cancelled = false;
    fetch(`/api/pincode/${form.pincode}`)
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d.found) setForm((f) => ({ ...f, city: f.city || d.city, state: f.state || d.state }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [form.pincode, editing]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch(editing === "new" ? "/api/customer/addresses" : `/api/customer/addresses/${editing}`, {
      method: editing === "new" ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, isDefault: makeDefault }),
    });
    const d = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(d.error || "Could not save the address.");
      return;
    }
    setList(d.addresses);
    setEditing(null);
    refresh();
  };

  const act = async (id: string, method: "PATCH" | "DELETE") => {
    if (method === "DELETE" && !confirm("Delete this address?")) return;
    const res = await fetch(`/api/customer/addresses/${id}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: method === "PATCH" ? JSON.stringify({ makeDefault: true }) : undefined,
    });
    const d = await res.json().catch(() => ({}));
    if (res.ok) {
      setList(d.addresses);
      refresh();
    }
  };

  if (list === null) return <p className="text-sm text-brand-teal/60">Loading addresses...</p>;

  if (editing) {
    const set = (k: keyof typeof EMPTY_ADDR) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((f) => ({ ...f, [k]: e.target.value }));
    return (
      <form onSubmit={save} className="rounded-2xl bg-white p-6 shadow-card space-y-4 max-w-xl">
        <h2 className="font-serif text-lg font-semibold text-brand-teal">
          {editing === "new" ? "Add New Address" : "Edit Address"}
        </h2>
        <div className="flex gap-2">
          {["Home", "Work", "Other"].map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setForm((f) => ({ ...f, label: l }))}
              className={`rounded-full px-4 py-1.5 text-xs font-medium ${
                form.label === l ? "bg-brand-teal text-brand-cream" : "border border-brand-teal/20 text-brand-teal"
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <L label="Full Name"><input required value={form.name} onChange={set("name")} className={inputCls} /></L>
          <L label="Phone"><input required type="tel" value={form.phone} onChange={set("phone")} className={inputCls} /></L>
        </div>
        <L label="Address (house no., street, area)"><input required value={form.address} onChange={set("address")} className={inputCls} /></L>
        <div className="grid gap-4 sm:grid-cols-3">
          <L label="Pincode"><input required type="tel" value={form.pincode} onChange={set("pincode")} className={inputCls} /></L>
          <L label="City"><input required value={form.city} onChange={set("city")} className={inputCls} /></L>
          <L label="State"><input required value={form.state} onChange={set("state")} className={inputCls} /></L>
        </div>
        <label className="flex items-center gap-2 text-sm text-brand-teal">
          <input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />
          Make this my default address
        </label>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-3">
          <button type="submit" disabled={saving} className="btn-gold flex-1 !py-2.5 text-sm">
            {saving ? "Saving..." : "Save Address"}
          </button>
          <button type="button" onClick={() => setEditing(null)} className="btn-outline !py-2.5 !px-5 text-sm">
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {list.map((a) => (
          <div key={a.id} className={`rounded-2xl bg-white p-5 shadow-card ${a.isDefault ? "ring-1 ring-brand-gold" : ""}`}>
            <div className="mb-2 flex items-center gap-2">
              <span className="rounded-full bg-brand-teal/5 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-brand-teal">
                {a.label}
              </span>
              {a.isDefault && (
                <span className="rounded-full bg-brand-gold/15 px-2.5 py-0.5 text-[11px] font-semibold text-brand-gold-dark">
                  Default
                </span>
              )}
            </div>
            <p className="text-sm font-medium text-brand-teal">{a.name}</p>
            <p className="text-sm text-brand-teal/70">
              {a.address}, {a.city}, {a.state} – {a.pincode}
            </p>
            <p className="text-sm text-brand-teal/70">📞 {a.phone}</p>
            <div className="mt-4 flex flex-wrap gap-4 text-xs font-medium">
              <button onClick={() => startEdit(a)} className="flex items-center gap-1 text-brand-teal hover:text-brand-gold-dark">
                <Pencil size={13} /> Edit
              </button>
              {!a.isDefault && (
                <button onClick={() => act(a.id, "PATCH")} className="flex items-center gap-1 text-brand-teal hover:text-brand-gold-dark">
                  <Star size={13} /> Make default
                </button>
              )}
              <button onClick={() => act(a.id, "DELETE")} className="flex items-center gap-1 text-red-600 hover:text-red-700">
                <Trash2 size={13} /> Delete
              </button>
            </div>
          </div>
        ))}
        <button
          onClick={startNew}
          className="flex min-h-[140px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand-teal/20 text-sm font-medium text-brand-teal hover:border-brand-gold hover:text-brand-gold-dark"
        >
          <Plus size={20} /> Add New Address
        </button>
      </div>
      <p className="text-xs text-brand-teal/60">
        Your default address is filled in automatically at checkout. You can pick any saved address there too.
      </p>
    </div>
  );
}

/* ---------------- Profile ---------------- */

function ProfileTab() {
  const { customer, refresh } = useCustomer();
  const [name, setName] = useState(customer?.name || "");
  const [phone, setPhone] = useState(customer?.phone || "");
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("saving");
    const res = await fetch("/api/customer/me", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, phone }),
    });
    if (!res.ok) {
      setStatus("error");
      return;
    }
    await refresh();
    setStatus("saved");
    setTimeout(() => setStatus("idle"), 2500);
  };

  return (
    <form onSubmit={save} className="rounded-2xl bg-white p-6 shadow-card space-y-4 max-w-xl">
      <h2 className="font-serif text-lg font-semibold text-brand-teal">My Profile</h2>
      <L label="Full Name"><input required minLength={2} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></L>
      <L label="Mobile Number"><input required minLength={8} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} /></L>
      <L label="Email">
        <input value={customer?.email || ""} disabled className={`${inputCls} bg-brand-teal/5 text-brand-teal/60`} />
      </L>
      {status === "error" && <p className="text-sm text-red-600">Please enter your name and a valid mobile number.</p>}
      <button type="submit" disabled={status === "saving"} className="btn-gold w-full !py-2.5 text-sm">
        {status === "saving" ? "Saving..." : status === "saved" ? "Saved!" : "Save Changes"}
      </button>
      <p className="text-xs text-brand-teal/60">
        Want to change your password?{" "}
        <Link href="/account/forgot-password" className="font-medium text-brand-gold-dark hover:underline">
          Reset it here
        </Link>
      </p>
    </form>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-brand-teal mb-1">{label}</label>
      {children}
    </div>
  );
}

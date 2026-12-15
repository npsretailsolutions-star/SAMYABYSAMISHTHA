"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Admin Dashboard switch for the Christmas theme (snowfall, red offer bar, Santa hat on the logo). */
export default function ChristmasToggle({ on, inSeason }: { on: boolean; inSeason: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(on);
  const [saving, setSaving] = useState(false);

  const toggle = async () => {
    const next = !value;
    setSaving(true);
    const res = await fetch("/api/admin/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key: "christmas_theme", value: next ? "on" : "off" }),
    });
    setSaving(false);
    if (res.ok) {
      setValue(next);
      router.refresh();
    }
  };

  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white p-5 shadow-card">
      <div>
        <p className="font-medium text-brand-teal">🎄 Christmas theme</p>
        <p className="text-xs text-brand-teal/60">
          Snowfall, festive offer bar and a Santa hat on the logo.{" "}
          {inSeason ? "Switches off by itself after 1 January." : "Only shows between 1 Dec and 1 Jan."}
        </p>
      </div>
      <button
        type="button"
        onClick={toggle}
        disabled={saving}
        aria-pressed={value}
        className={`relative h-7 w-12 rounded-full transition-colors disabled:opacity-50 ${
          value ? "bg-emerald-600" : "bg-brand-teal/20"
        }`}
      >
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${value ? "left-6" : "left-1"}`}
        />
        <span className="sr-only">{value ? "Turn off" : "Turn on"}</span>
      </button>
    </div>
  );
}

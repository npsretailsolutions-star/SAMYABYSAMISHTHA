import { BadgePercent } from "lucide-react";
import type { OfferData } from "@/lib/offers";

// Shows the labels of the active offers flagged "show in top bar" (Admin → Coupons).
// Christmas theme: festive red bar with a greeting in front of the offers.
export default function PromoBar({ offers, christmas = false }: { offers: OfferData[]; christmas?: boolean }) {
  const labels = offers.filter((o) => o.showInPromoBar).map((o) => o.label);
  if (labels.length === 0 && !christmas) return null;

  return (
    <div
      className={
        christmas
          ? "bg-gradient-to-r from-[#7a1424] via-[#9b1c2e] to-[#7a1424] text-[#fdf3dc]"
          : "bg-brand-teal-dark text-brand-cream"
      }
    >
      <div className="container-px mx-auto flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 py-2 text-center text-[11px] sm:text-xs font-medium tracking-wide">
        {christmas && (
          <span className="flex items-center gap-1.5 font-semibold text-[#f3d27a]">
            🎄 Merry Christmas from Samya!
          </span>
        )}
        {labels.map((label, i) => (
          <span key={i} className="flex items-center gap-2.5">
            {(i > 0 || christmas) && <span className="hidden sm:inline opacity-40">•</span>}
            <span className="flex items-center gap-1.5">
              {i === 0 && !christmas && <BadgePercent size={14} className="text-brand-gold-light shrink-0" />}
              {label}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}

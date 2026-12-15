"use client";

import { useEffect, useState } from "react";

type Flake = { left: number; size: number; duration: number; delay: number; drift: number; opacity: number };

/** Light CSS snowfall for the Christmas theme. Never blocks clicks; off for "reduce motion" users. */
export default function Snowfall({ count = 26 }: { count?: number }) {
  const [flakes, setFlakes] = useState<Flake[]>([]);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const n = window.innerWidth < 640 ? Math.round(count * 0.6) : count;
    setFlakes(
      Array.from({ length: n }, () => ({
        left: Math.random() * 100,
        size: 4 + Math.random() * 6,
        duration: 9 + Math.random() * 10,
        delay: -Math.random() * 18,
        drift: (Math.random() - 0.5) * 80,
        opacity: 0.5 + Math.random() * 0.4,
      }))
    );
  }, [count]);

  if (flakes.length === 0) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-30 overflow-hidden">
      {flakes.map((f, i) => (
        <span
          key={i}
          className="snowflake absolute -top-4 rounded-full bg-white"
          style={
            {
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              "--drift": `${f.drift}px`,
              boxShadow: "0 0 6px rgba(255,255,255,0.9), 0 0 2px rgba(11,61,58,0.35)",
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

"use client";

import Link from "next/link";
import { Panel } from "@/app/components/fifa/Panel";
import { FIFA_ART, FIFA_COLORS } from "@/app/theme/fifa";
import type { GameMode } from "@/lib/game-modes";

type Props = {
  mode: GameMode;
  href?: string;
  compact?: boolean;
};

export function ModeCard({ mode, href, compact = false }: Props) {
  const art = FIFA_ART[mode.artKey];
  const target = href ?? `/modes/${mode.slug}`;

  return (
    <Link className="block h-full" href={target}>
      <Panel className="h-full" dim={compact}>
        <div className="grid h-full grid-cols-12">
          <div
            className={`relative z-10 col-span-7 flex flex-col ${compact ? "p-5" : "p-6 md:p-7"}`}
          >
            <p
              className="text-[10px] tracking-[0.2em] uppercase"
              style={{ color: mode.accent }}
            >
              Game mode
            </p>
            <h3
              className={`fifa-display tracking-[0.08em] text-white ${compact ? "mt-1 text-2xl" : "mt-2 text-3xl"}`}
            >
              {mode.shortName}
            </h3>
            <p
              className={`mt-2 text-sm leading-relaxed ${compact ? "line-clamp-2" : ""}`}
              style={{ color: FIFA_COLORS.sub }}
            >
              {compact ? mode.tagline : mode.summary}
            </p>
            {compact ? null : (
              <span className="mt-auto pt-5 text-[11px] font-semibold tracking-[0.16em] text-[var(--fifa-gold-1)] uppercase">
                Open table →
              </span>
            )}
          </div>
          <div className="relative col-span-5 min-h-[140px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
              src={art}
            />
            <div
              className="absolute inset-0"
              style={{
                background: `linear-gradient(135deg, transparent 20%, ${mode.accent}33), linear-gradient(180deg, transparent, rgba(0,0,0,.55))`,
              }}
            />
          </div>
        </div>
      </Panel>
    </Link>
  );
}

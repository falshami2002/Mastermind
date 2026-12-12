"use client";

import Link from "next/link";
import type { FifaNavId } from "@/app/theme/fifa";
import { FIFA_COLORS, FIFA_NAV } from "@/app/theme/fifa";

export type DockedNavProps = {
  active?: FifaNavId;
};

export function DockedNav({ active = "home" }: DockedNavProps) {
  return (
    <div className="w-full pt-4">
      <div className="mx-auto w-full max-w-[1280px] px-6">
        <nav
          aria-label="Primary"
          className="relative flex h-12 items-center gap-8 px-2 select-none md:px-6"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-white/25" />

          {FIFA_NAV.map((tab) => {
            const isActive = tab.id === active;
            return (
              <Link
                className={`group relative pb-1 text-[13px] font-semibold tracking-[0.14em] uppercase transition-colors ${
                  isActive
                    ? "text-[var(--fifa-gold-1)]"
                    : "text-white/80 hover:text-[var(--fifa-gold-1)]"
                }`}
                href={tab.href}
                key={tab.id}
              >
                {tab.label}
                <span
                  className={`absolute -top-[13px] right-0 left-0 h-px transition-opacity ${
                    isActive
                      ? "opacity-100"
                      : "opacity-0 group-hover:opacity-100"
                  }`}
                  style={{
                    background: isActive
                      ? `linear-gradient(90deg, rgba(246,201,69,0) 0%, rgba(246,201,69,0.7) 20%, ${FIFA_COLORS.gold1} 40%, ${FIFA_COLORS.gold2} 60%, rgba(246,201,69,0.7) 80%, rgba(246,201,69,0) 100%)`
                      : `linear-gradient(90deg, transparent, ${FIFA_COLORS.gold1}, transparent)`,
                    boxShadow: isActive
                      ? "0 0 8px rgba(246,201,69,1), 0 0 16px rgba(255,159,26,0.95), 0 0 24px rgba(246,201,69,0.8)"
                      : "none",
                  }}
                />
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}

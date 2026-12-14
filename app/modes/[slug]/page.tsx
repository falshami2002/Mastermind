"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { GameModeTable } from "@/app/components/modes/GameModeTable";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { getGameMode } from "@/lib/game-modes";

export default function ModeDetailPage() {
  const params = useParams<{ slug: string }>();
  const slug = typeof params.slug === "string" ? params.slug : "";
  const mode = getGameMode(slug);

  if (!mode) {
    return (
      <FifaShell active="modes">
        <div className="py-16 text-center">
          <h1 className="fifa-display text-4xl text-white">MODE NOT FOUND</h1>
          <p className="mt-3 text-sm" style={{ color: FIFA_COLORS.sub }}>
            That table is not in the catalogue.
          </p>
          <Link
            className="mt-6 inline-flex text-sm tracking-[0.14em] text-[var(--fifa-gold-1)] uppercase hover:underline"
            href="/modes"
          >
            Back to modes
          </Link>
        </div>
      </FifaShell>
    );
  }

  return (
    <FifaShell active="modes">
      <div className="mb-5 flex flex-wrap items-center gap-3 pt-2 text-[11px] tracking-[0.16em] uppercase">
        <Link
          className="text-white/50 hover:text-[var(--fifa-gold-1)]"
          href="/modes"
        >
          Modes
        </Link>
        <span className="text-white/25">/</span>
        <span style={{ color: mode.accent }}>{mode.shortName}</span>
        <Link
          className="ml-auto text-[var(--fifa-gold-1)] hover:underline"
          href="/dashboard?mode=create"
        >
          Play lobby →
        </Link>
      </div>
      <GameModeTable mode={mode} />
    </FifaShell>
  );
}

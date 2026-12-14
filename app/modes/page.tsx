"use client";

import Link from "next/link";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { ModeCard } from "@/app/components/fifa/ModeCard";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { GAME_MODES } from "@/lib/game-modes";

export default function ModesPage() {
  return (
    <FifaShell active="modes">
      <header className="mb-6 pt-2">
        <p className="text-[11px] tracking-[0.2em] text-[var(--fifa-gold-1)] uppercase">
          Catalogue
        </p>
        <h1 className="fifa-display mt-1 text-4xl text-white md:text-5xl">
          GAME MODES
        </h1>
        <p
          className="mt-2 max-w-2xl text-sm"
          style={{ color: FIFA_COLORS.sub }}
        >
          SDS-style 1v1 tables. Open a mode to preview the board, then create a
          lobby from Play when you are ready to invite a friend.
        </p>
        <Link
          className="mt-4 inline-flex border border-[var(--fifa-gold-1)]/70 bg-[#141820]/85 px-4 py-2 text-xs font-semibold tracking-[0.14em] text-[var(--fifa-gold-1)] uppercase transition hover:bg-white hover:text-black"
          href="/dashboard?mode=create"
        >
          Create lobby
        </Link>
      </header>

      <div className="grid grid-cols-12 gap-5">
        {GAME_MODES.map((mode) => (
          <div
            className="col-span-12 md:col-span-6 xl:col-span-4"
            key={mode.id}
          >
            <ModeCard mode={mode} />
          </div>
        ))}
      </div>
    </FifaShell>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { ModeCard } from "@/app/components/fifa/ModeCard";
import { Panel } from "@/app/components/fifa/Panel";
import { useAuthUser } from "@/app/components/useAuthUser";
import { FIFA_ART, FIFA_COLORS } from "@/app/theme/fifa";
import { GAME_MODES } from "@/lib/game-modes";
import type { PlayerStats } from "@/lib/player-stats";
import {
  clearLegacyLocalStats,
  defaultPlayerStats,
  formString,
  winRate,
} from "@/lib/player-stats";
import { fetchMyProfileStats } from "@/lib/profile-api";

type KickOffStatus = "guest" | "loading" | "ready" | "error";

function KickOffCard({
  stats,
  status,
}: {
  stats: PlayerStats;
  status: KickOffStatus;
}) {
  const showRecord = status === "ready";
  let recordLabel = "—";
  if (showRecord) {
    recordLabel = `${stats.wins}-${stats.losses}`;
  } else if (status === "loading") {
    recordLabel = "…";
  }

  return (
    <Panel className="col-span-12 md:col-span-6">
      <Link className="block" href="/profile">
        <div className="p-6 md:p-8">
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" className="h-10 w-10" src={FIFA_ART.crest} />
            <span className="fifa-display text-2xl tracking-[0.12em] text-white">
              MASTERMIND
            </span>
          </div>
          <div className="fifa-display mt-4 text-[56px] leading-none text-white">
            {recordLabel}
          </div>
          <div className="mt-6 text-sm tracking-[0.14em] text-white/80 uppercase">
            Form
          </div>
          {status === "ready" ? (
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-semibold text-white">
              <span className="bg-black/30 px-2 py-0.5">▲ {stats.wins}</span>
              <span className="bg-black/30 px-2 py-0.5">▼ {stats.losses}</span>
              <span>{formString(stats)}</span>
              <span className="text-white/50">{winRate(stats)}% WR</span>
            </div>
          ) : null}
          {status === "loading" ? (
            <p className="mt-1 text-sm" style={{ color: FIFA_COLORS.sub }}>
              Loading form…
            </p>
          ) : null}
          {status === "error" ? (
            <p className="mt-1 text-sm" style={{ color: FIFA_COLORS.sub }}>
              Could not load form. Open profile to retry.
            </p>
          ) : null}
          {status === "guest" ? (
            <p className="mt-1 text-sm" style={{ color: FIFA_COLORS.sub }}>
              Sign in to keep W/L and form across devices.
            </p>
          ) : null}
          <p className="mt-4 text-[11px] tracking-[0.14em] text-[var(--fifa-gold-1)] uppercase">
            Open profile →
          </p>
        </div>
      </Link>
    </Panel>
  );
}

function CatalogueCard() {
  return (
    <Panel className="col-span-12 md:col-span-6">
      <div className="grid grid-cols-12">
        <div className="relative z-10 col-span-12 p-6 md:col-span-7 md:p-8">
          <h3 className="fifa-display text-3xl tracking-[0.08em] text-white">
            HEAD TO HEAD
          </h3>
          <div
            className="mt-2 text-sm tracking-[0.12em] uppercase"
            style={{ color: FIFA_COLORS.sub }}
          >
            1v1 quickplay · invite a friend
          </div>

          <div
            className="mt-6 text-sm leading-relaxed"
            style={{ color: FIFA_COLORS.sub }}
          >
            Create a lobby, share the code, pick a mode, and play SDS-style
            football quizzes online.
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              className={[
                "text-sm font-semibold px-4 py-2 uppercase tracking-[0.08em] transition-colors duration-200",
                "bg-[#141820]/85 border border-yellow-400/70 text-yellow-300",
                "hover:bg-white hover:border-white hover:text-black",
                "shadow-sm hover:shadow",
              ].join(" ")}
              href="/dashboard?mode=create"
            >
              Create
            </Link>
            <Link
              className={[
                "text-sm font-semibold px-4 py-2 uppercase tracking-[0.08em] transition-colors duration-200",
                "bg-[#141820]/85 border border-yellow-400/70 text-yellow-300",
                "hover:bg-white hover:border-white hover:text-black",
                "shadow-sm hover:shadow",
              ].join(" ")}
              href="/dashboard?mode=join"
            >
              Join
            </Link>
            <Link
              className="px-4 py-2 text-sm font-semibold tracking-[0.08em] text-[var(--fifa-gold-1)] uppercase hover:underline"
              href="/modes"
            >
              Modes
            </Link>
          </div>
        </div>

        <div className="relative col-span-12 min-h-[180px] md:col-span-5 md:min-h-[220px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            alt=""
            className="absolute inset-0 h-full w-full object-cover"
            src={FIFA_ART.ball}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(500px 400px at 40% 50%, rgba(255,255,255,.05), transparent 60%)",
            }}
          />
        </div>
      </div>
    </Panel>
  );
}

export default function HomePage() {
  const { user, loading } = useAuthUser();
  const [stats, setStats] = useState<PlayerStats>(defaultPlayerStats());
  const [statsStatus, setStatsStatus] = useState<KickOffStatus>("loading");
  const signedIn = Boolean(user);

  useEffect(() => {
    clearLegacyLocalStats();
  }, []);

  useEffect(() => {
    if (loading) {
      setStatsStatus("loading");
      return;
    }
    if (!signedIn) {
      setStats(defaultPlayerStats());
      setStatsStatus("guest");
      return;
    }
    let cancelled = false;
    setStatsStatus("loading");
    void fetchMyProfileStats()
      .then((next) => {
        if (cancelled) {
          return;
        }
        setStats(next);
        setStatsStatus("ready");
      })
      .catch(() => {
        if (cancelled) {
          return;
        }
        setStats(defaultPlayerStats());
        setStatsStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, loading]);

  const featured = GAME_MODES.slice(0, 2);

  return (
    <FifaShell active="home">
      <main className="grid grid-cols-12 gap-5 pt-2">
        <KickOffCard stats={stats} status={statsStatus} />
        <CatalogueCard />
        {featured.map((mode) => (
          <div className="col-span-12 md:col-span-6" key={mode.id}>
            <ModeCard compact mode={mode} />
          </div>
        ))}
      </main>
    </FifaShell>
  );
}

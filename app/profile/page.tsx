"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";
import { useAuthUser } from "@/app/components/useAuthUser";
import { FIFA_ART, FIFA_COLORS } from "@/app/theme/fifa";
import { GAME_MODES } from "@/lib/game-modes";
import { loadPlayerSession } from "@/lib/player-session";
import type { PlayerStats } from "@/lib/player-stats";
import {
  defaultPlayerStats,
  formString,
  loadPlayerStats,
  recordMatchResult,
  savePlayerStats,
  winRate,
} from "@/lib/player-stats";

export default function ProfilePage() {
  const { user, loading, displayName: authName } = useAuthUser();
  const [stats, setStats] = useState<PlayerStats>(defaultPlayerStats());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const local = loadPlayerStats();
    const session = loadPlayerSession();
    const name =
      local.displayName.trim() ||
      authName ||
      session.displayName ||
      user?.email?.split("@")[0] ||
      "";
    const next =
      name && name !== local.displayName
        ? savePlayerStats({ ...local, displayName: name })
        : local;
    setStats(next);
    setReady(true);
  }, [authName, user?.email]);

  const modeRows = useMemo(
    () =>
      GAME_MODES.map((mode) => ({
        mode,
        record: stats.byMode[mode.id] ?? { played: 0, wins: 0, losses: 0 },
      })),
    [stats.byMode]
  );

  function seedDemoForm() {
    let next = stats;
    next = recordMatchResult(next, {
      result: "W",
      modeId: "buzzer",
      displayName: stats.displayName,
    });
    next = recordMatchResult(next, {
      result: "L",
      modeId: "career-paths",
      displayName: stats.displayName,
    });
    next = recordMatchResult(next, {
      result: "W",
      modeId: "lies",
      displayName: stats.displayName,
    });
    setStats(next);
  }

  function clearStats() {
    const wiped = savePlayerStats(
      defaultPlayerStats(stats.displayName || authName || "")
    );
    setStats(wiped);
  }

  return (
    <FifaShell active="profile">
      <header className="mb-6 pt-2">
        <p className="text-[11px] tracking-[0.2em] text-[var(--fifa-gold-1)] uppercase">
          Squad card
        </p>
        <h1 className="fifa-display mt-1 text-4xl text-white md:text-5xl">
          PROFILE
        </h1>
        <p
          className="mt-2 max-w-2xl text-sm"
          style={{ color: FIFA_COLORS.sub }}
        >
          Form and mode splits stay on this device until match results are saved
          to Supabase. Sign-in still identifies your lobby seats.
        </p>
      </header>

      <div className="grid grid-cols-12 gap-5">
        <Panel className="col-span-12 md:col-span-5" hoverLift={false}>
          <div className="relative min-h-[220px] overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-50"
              src={FIFA_ART.messi}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0F1319] via-[#0F1319]/70 to-transparent" />
            <div className="relative z-10 flex h-full flex-col justify-end p-6 md:p-8">
              <p className="text-[11px] tracking-[0.18em] text-white/55 uppercase">
                {accountLabel(loading, Boolean(user))}
              </p>
              <h2 className="fifa-display mt-1 text-4xl text-white">
                {(ready ? stats.displayName : authName) || "PLAYER"}
              </h2>
              {user?.email ? (
                <p className="mt-1 text-sm text-white/60">{user.email}</p>
              ) : (
                <Link
                  className="mt-2 text-sm text-[var(--fifa-gold-1)] hover:underline"
                  href="/login?next=/profile"
                >
                  Sign in to bind lobbies
                </Link>
              )}
            </div>
          </div>
        </Panel>

        <Panel className="col-span-12 md:col-span-7" hoverLift={false}>
          <div className="grid grid-cols-2 gap-4 p-6 md:grid-cols-4 md:p-8">
            <StatBlock label="Level" value={String(stats.level)} />
            <StatBlock label="XP" value={String(stats.xp)} />
            <StatBlock label="Played" value={String(stats.played)} />
            <StatBlock label="Win %" value={`${winRate(stats)}%`} />
            <StatBlock
              accent="success"
              label="Wins"
              value={String(stats.wins)}
            />
            <StatBlock
              accent="danger"
              label="Losses"
              value={String(stats.losses)}
            />
            <StatBlock label="Draws" value={String(stats.draws)} />
            <StatBlock label="Form" value={formString(stats)} wide />
          </div>
          <div className="flex flex-wrap gap-3 border-t border-white/10 px-6 py-4 md:px-8">
            <FifaButton onClick={seedDemoForm} variant="ghost">
              Seed demo form
            </FifaButton>
            <FifaButton onClick={clearStats} variant="ghost">
              Clear local stats
            </FifaButton>
            <Link
              className="inline-flex items-center px-3 text-xs tracking-[0.14em] text-[var(--fifa-gold-1)] uppercase hover:underline"
              href="/modes"
            >
              Browse modes
            </Link>
          </div>
        </Panel>

        <Panel className="col-span-12" hoverLift={false}>
          <div className="p-6 md:p-8">
            <h3 className="fifa-display text-2xl tracking-[0.08em] text-white">
              BY MODE
            </h3>
            <p className="mt-1 text-sm" style={{ color: FIFA_COLORS.sub }}>
              Splits fill in as matches complete. Demo seed writes sample rows
              only on this browser.
            </p>
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] tracking-[0.14em] text-white/45 uppercase">
                    <th className="py-2 pr-4 font-semibold">Mode</th>
                    <th className="py-2 pr-4 font-semibold">Played</th>
                    <th className="py-2 pr-4 font-semibold">Wins</th>
                    <th className="py-2 font-semibold">Losses</th>
                  </tr>
                </thead>
                <tbody>
                  {modeRows.map(({ mode, record }) => (
                    <tr
                      className="border-b border-white/5 text-white/85"
                      key={mode.id}
                    >
                      <td className="py-3 pr-4">
                        <Link
                          className="font-semibold tracking-[0.08em] uppercase hover:text-[var(--fifa-gold-1)]"
                          href={`/modes/${mode.slug}`}
                        >
                          {mode.shortName}
                        </Link>
                      </td>
                      <td className="py-3 pr-4">{record.played}</td>
                      <td className="py-3 pr-4">{record.wins}</td>
                      <td className="py-3">{record.losses}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Panel>
      </div>
    </FifaShell>
  );
}

function accountLabel(loading: boolean, signedIn: boolean): string {
  if (loading) {
    return "Checking account…";
  }
  if (signedIn) {
    return "Signed in";
  }
  return "Guest";
}

function StatBlock({
  label,
  value,
  accent,
  wide,
}: {
  label: string;
  value: string;
  accent?: "success" | "danger";
  wide?: boolean;
}) {
  let color: string = FIFA_COLORS.text;
  if (accent === "success") {
    color = FIFA_COLORS.success;
  } else if (accent === "danger") {
    color = FIFA_COLORS.danger;
  }

  return (
    <div className={wide ? "col-span-2" : undefined}>
      <div className="text-[10px] tracking-[0.16em] text-white/45 uppercase">
        {label}
      </div>
      <div className="fifa-display mt-1 text-3xl" style={{ color }}>
        {value}
      </div>
    </div>
  );
}

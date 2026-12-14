"use client";

import { useEffect, useMemo, useState } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { Panel } from "@/app/components/fifa/Panel";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { getGameMode } from "@/lib/game-modes";
import {
  advanceMatch,
  answerMatch,
  buzzMatch,
  getMatch,
  MatchApiError,
  openMatchTurn,
  revealMatchCrest,
} from "@/lib/match-api";
import type { MatchPublic } from "@/lib/match-types";

type Props = {
  initialMatch: MatchPublic;
};

export function LiveMatchBoard({ initialMatch }: Props) {
  const [match, setMatch] = useState(initialMatch);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (match.status !== "active") {
      return;
    }
    const timer = window.setInterval(() => {
      void getMatch(match.id)
        .then((next) => {
          setMatch((current) =>
            next.version >= current.version ? next : current
          );
        })
        .catch(() => {
          // Keep local board if a poll fails.
        });
    }, 1500);
    return () => {
      window.clearInterval(timer);
    };
  }, [match.id, match.status]);

  const mode = getGameMode(match.mode);
  const youId = match.your_player_id ?? null;
  const you = match.players.find((player) => player.id === youId) ?? null;
  const isAnswering = Boolean(youId && match.answering_player_id === youId);
  const canBuzz = match.phase === "open" && match.status === "active";
  const canReveal =
    match.mode === "career-paths" &&
    (match.phase === "open" || match.phase === "steal");
  const canAdvance = match.phase === "between";
  const canOpenTurn =
    match.status === "active" &&
    (match.phase === "open" || match.phase === "prompt") &&
    match.mode !== "buzzer" &&
    match.mode !== "career-paths";

  const crests = match.prompt_payload.crests ?? [];
  const revealed = match.prompt_payload.revealed ?? 0;

  const scoreline = useMemo(
    () =>
      match.players
        .slice()
        .sort((a, b) => a.seat - b.seat)
        .map((player) => `${player.display_name} ${player.score}`)
        .join("  ·  "),
    [match.players]
  );

  async function run(action: () => Promise<MatchPublic>) {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      setMatch(next);
      setAnswer("");
    } catch (err) {
      if (err instanceof MatchApiError && err.match) {
        const snapshot = err.match;
        setMatch((current) =>
          snapshot.version >= current.version ? snapshot : current
        );
      }
      setError(err instanceof Error ? err.message : "Match action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-12 gap-5">
      <Panel className="col-span-12 lg:col-span-8" hoverLift={false}>
        <div className="flex flex-col gap-5 p-6 md:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p
                className="text-[11px] tracking-[0.2em] uppercase"
                style={{ color: mode?.accent ?? FIFA_COLORS.gold1 }}
              >
                Live match · {mode?.shortName ?? match.mode}
              </p>
              <h1 className="fifa-display mt-1 text-4xl text-white md:text-5xl">
                {match.status === "finished" ? "FULL TIME" : "IN PLAY"}
              </h1>
              <p className="mt-2 text-sm" style={{ color: FIFA_COLORS.sub }}>
                Q{match.question_index + 1} / {match.question_total} · phase{" "}
                {match.phase}
              </p>
            </div>
            <div className="border border-white/15 bg-black/35 px-4 py-3 text-sm text-white">
              {scoreline}
            </div>
          </div>

          <div className="border border-white/10 bg-black/30 p-5 md:p-6">
            <p className="text-[11px] tracking-[0.16em] text-white/45 uppercase">
              Prompt
            </p>
            <p className="fifa-display mt-2 text-2xl text-white md:text-3xl">
              {match.prompt_text}
            </p>

            {match.mode === "career-paths" ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {crests.slice(0, revealed + 1).map((crest) => (
                  <span
                    className="border border-white/20 bg-[#141820] px-3 py-2 text-xs font-semibold tracking-[0.12em] text-white uppercase"
                    key={crest}
                  >
                    {crest}
                  </span>
                ))}
              </div>
            ) : null}

            {isAnswering ? (
              <div className="mt-5 max-w-md">
                <FifaField
                  label="Your answer"
                  onChange={(event) => setAnswer(event.target.value)}
                  placeholder="Type and lock in…"
                  value={answer}
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap gap-3">
            {canBuzz ? (
              <FifaButton
                disabled={busy}
                onClick={() =>
                  void run(() => buzzMatch(match.id, match.version))
                }
                variant="solid"
              >
                Buzz
              </FifaButton>
            ) : null}

            {canReveal ? (
              <FifaButton
                disabled={busy}
                onClick={() => void run(() => revealMatchCrest(match.id))}
                variant="ghost"
              >
                Reveal crest
              </FifaButton>
            ) : null}

            {canOpenTurn && you ? (
              <FifaButton
                disabled={busy}
                onClick={() => void run(() => openMatchTurn(match.id, you.id))}
                variant="solid"
              >
                Open my turn
              </FifaButton>
            ) : null}

            {isAnswering ? (
              <FifaButton
                disabled={busy || answer.trim().length < 1}
                onClick={() => void run(() => answerMatch(match.id, answer))}
                variant="solid"
              >
                Lock answer
              </FifaButton>
            ) : null}

            {canAdvance ? (
              <FifaButton
                disabled={busy}
                onClick={() => void run(() => advanceMatch(match.id))}
                variant="solid"
              >
                Next question
              </FifaButton>
            ) : null}
          </div>

          {error ? (
            <p className="text-sm" style={{ color: FIFA_COLORS.danger }}>
              {error}
            </p>
          ) : null}
        </div>
      </Panel>

      <Panel className="col-span-12 lg:col-span-4" hoverLift={false}>
        <div className="flex h-full flex-col gap-4 p-6 md:p-7">
          <h2 className="fifa-display text-2xl tracking-[0.08em] text-white">
            PLAYERS
          </h2>
          <ul className="flex flex-col gap-2">
            {match.players
              .slice()
              .sort((a, b) => a.seat - b.seat)
              .map((player) => (
                <li
                  className="flex items-center justify-between border border-white/10 bg-black/25 px-3 py-2 text-sm text-white"
                  key={player.id}
                >
                  <span>
                    {player.display_name}
                    {player.id === youId ? (
                      <span className="ml-2 text-[10px] tracking-[0.14em] text-[var(--fifa-gold-1)] uppercase">
                        You
                      </span>
                    ) : null}
                    {player.id === match.answering_player_id ? (
                      <span className="ml-2 text-[10px] tracking-[0.14em] text-white/50 uppercase">
                        Answering
                      </span>
                    ) : null}
                  </span>
                  <span className="fifa-display text-2xl">{player.score}</span>
                </li>
              ))}
          </ul>
          <p
            className="mt-auto text-xs leading-relaxed"
            style={{ color: FIFA_COLORS.sub }}
          >
            Server grades answers. Buzz is atomic. Re-run
            `supabase/match-schema.sql` if start fails on missing questions.
          </p>
        </div>
      </Panel>
    </div>
  );
}

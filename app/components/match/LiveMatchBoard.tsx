"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { Panel } from "@/app/components/fifa/Panel";
import { useMatchRealtime } from "@/app/components/match/useMatchRealtime";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { getGameMode } from "@/lib/game-modes";
import { leaveLobby } from "@/lib/lobby-api";
import {
  advanceMatch,
  answerMatch,
  buzzMatch,
  challengeMatchBid,
  getActiveMatchForLobby,
  getMatch,
  MatchApiError,
  passMatchTurn,
  proveMatchBid,
  raiseMatchBid,
  resolveMatchTimeout,
  revealMatchCrest,
  tickMatchStream,
} from "@/lib/match-api";
import { applyLiveStream, mergeMatchSnapshot } from "@/lib/match-public";
import type { MatchPublic } from "@/lib/match-types";
import { clearLobbyMembership, loadPlayerSession } from "@/lib/player-session";

/** Slow safety net if a broadcast is dropped. */
const FALLBACK_POLL_MS = 12_000;
/** If the server stream misses a word, one seated board can catch up. */
const BUZZER_STALL_MS = 1500;

type Props = {
  initialMatch: MatchPublic;
};

function secondsLeft(endsAt: string | null, nowMs: number): number | null {
  if (!endsAt) {
    return null;
  }
  const endsMs = Date.parse(endsAt);
  if (Number.isNaN(endsMs)) {
    return null;
  }
  return Math.max(0, Math.ceil((endsMs - nowMs) / 1000));
}

function turnChanged(previous: MatchPublic, next: MatchPublic): boolean {
  return (
    previous.question_index !== next.question_index ||
    previous.phase !== next.phase ||
    previous.answering_player_id !== next.answering_player_id ||
    // WDYK can return to the same player on the same question with a fresh clock.
    previous.phase_ends_at !== next.phase_ends_at
  );
}

export function LiveMatchBoard({ initialMatch }: Props) {
  const router = useRouter();
  const [match, setMatch] = useState(initialMatch);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const resolvingTimeoutFor = useRef<string | null>(null);
  const lastStreamAdvanceAt = useRef(Date.now());
  const applyMatchSnapshot = useRef((next: MatchPublic) => {
    setMatch((current) => {
      const merged = mergeMatchSnapshot(current, next);
      if (merged === current) {
        return current;
      }
      if (turnChanged(current, merged)) {
        setAnswer("");
      }
      if (
        merged.prompt_text !== current.prompt_text ||
        (merged.prompt_payload.crests?.length ?? 0) !==
          (current.prompt_payload.crests?.length ?? 0)
      ) {
        lastStreamAdvanceAt.current = Date.now();
      }
      return merged;
    });
  });

  const refreshFromServer = useCallback(async () => {
    try {
      const next = await getMatch(match.id);
      applyMatchSnapshot.current(next);
    } catch {
      // Keep local board if a refresh fails.
    }
  }, [match.id]);

  const applyStream = useCallback(
    (stream: {
      question_index?: number;
      match_version?: number;
      visible_prompt?: string;
      visible_crests?: string[];
      stream_complete?: boolean;
      revealed?: number;
    }) => {
      if (!(stream.visible_prompt || stream.visible_crests)) {
        return;
      }
      setMatch((current) => {
        const next = applyLiveStream(current, {
          question_index: stream.question_index ?? current.question_index,
          match_version: stream.match_version ?? current.version,
          visible_prompt: stream.visible_prompt ?? current.prompt_text,
          visible_crests: Array.isArray(stream.visible_crests)
            ? stream.visible_crests
            : (current.prompt_payload.crests ?? []),
          stream_complete: Boolean(stream.stream_complete),
          revealed: stream.revealed ?? current.prompt_payload.revealed ?? 0,
        });
        if (next !== current) {
          lastStreamAdvanceAt.current = Date.now();
        }
        return next;
      });
    },
    []
  );

  const { isConnected, notifyPeers } = useMatchRealtime({
    matchId: match.id,
    enabled: match.status === "active",
    onRefresh: refreshFromServer,
    onStream: applyStream,
  });

  // After full time, follow the lobby into the next series match.
  useEffect(() => {
    if (match.status !== "finished") {
      return;
    }
    let cancelled = false;
    const enterNextMatch = () => {
      void getActiveMatchForLobby(match.lobby_id)
        .then((next) => {
          if (!cancelled && next?.id && next.id !== match.id) {
            router.replace(`/match/${next.id}`);
          }
        })
        .catch(() => {
          /* stay on full time until the lobby or a later poll finds a match */
        });
    };
    enterNextMatch();
    const timer = window.setInterval(enterNextMatch, 2500);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [match.id, match.lobby_id, match.status, router]);

  // Rare fallback if a peer broadcast is missed (leave/forfeit still wakes via seats).
  useEffect(() => {
    if (match.status !== "active") {
      return;
    }
    void refreshFromServer();
    const timer = window.setInterval(() => {
      void refreshFromServer();
    }, FALLBACK_POLL_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [match.status, refreshFromServer]);

  useEffect(() => {
    if (match.status !== "active") {
      return;
    }
    const needsTick =
      match.mode === "buzzer" ||
      Boolean(match.phase_ends_at) ||
      match.mode === "career-paths";
    if (!needsTick) {
      return;
    }
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => {
      window.clearInterval(timer);
    };
  }, [match.status, match.mode, match.phase_ends_at]);

  // Career still ticks so a missed reveal publish cannot hide the next club.
  // Buzzer words are published by the server clock; a seated board ticks only
  // if that prefix stops advancing.
  useEffect(() => {
    if (
      match.status !== "active" ||
      match.prompt_payload.stream_complete ||
      (match.mode !== "buzzer" && match.mode !== "career-paths")
    ) {
      return;
    }
    if (match.mode === "buzzer" && match.phase !== "open") {
      return;
    }
    let cancelled = false;
    const pushStream = () => {
      void tickMatchStream(match.id)
        .then((next) => {
          if (!cancelled) {
            applyMatchSnapshot.current(next);
            lastStreamAdvanceAt.current = Date.now();
          }
        })
        .catch(() => {
          /* clock tick will retry */
        });
    };
    if (match.mode === "career-paths") {
      pushStream();
      const timer = window.setInterval(pushStream, 1000);
      return () => {
        cancelled = true;
        window.clearInterval(timer);
      };
    }
    lastStreamAdvanceAt.current = Date.now();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "hidden") {
        return;
      }
      if (Date.now() - lastStreamAdvanceAt.current < BUZZER_STALL_MS) {
        return;
      }
      pushStream();
    }, 750);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [
    match.id,
    match.mode,
    match.phase,
    match.prompt_payload.stream_complete,
    match.status,
  ]);

  useEffect(() => {
    if (
      resolvingTimeoutFor.current &&
      resolvingTimeoutFor.current !== match.phase_ends_at
    ) {
      resolvingTimeoutFor.current = null;
    }
  }, [match.phase_ends_at]);

  useEffect(() => {
    if (
      match.status !== "active" ||
      !match.phase_ends_at ||
      Date.parse(match.phase_ends_at) > nowMs
    ) {
      return;
    }
    const endsAt = match.phase_ends_at;
    if (resolvingTimeoutFor.current === endsAt) {
      return;
    }
    resolvingTimeoutFor.current = endsAt;
    void resolveMatchTimeout(match.id)
      .then((next) => {
        applyMatchSnapshot.current(next);
        notifyPeers();
        // Skip clearing errors if a newer deadline already superseded this call.
        if (resolvingTimeoutFor.current === endsAt) {
          setError(null);
        }
      })
      .catch((err) => {
        if (err instanceof MatchApiError && err.match) {
          applyMatchSnapshot.current(err.match);
        } else {
          // Timeout rejected (clock skew / extended deadline) — reload server state.
          void refreshFromServer();
        }
        // Slow retry — avoid posting /timeout on every 100ms tick.
        window.setTimeout(() => {
          if (resolvingTimeoutFor.current === endsAt) {
            resolvingTimeoutFor.current = null;
          }
        }, 1000);
      });
  }, [
    match.id,
    match.phase_ends_at,
    match.status,
    nowMs,
    notifyPeers,
    refreshFromServer,
  ]);

  const mode = getGameMode(match.mode);
  const youId = match.your_player_id ?? null;
  const isAnswering = Boolean(youId && match.answering_player_id === youId);
  const canBuzz =
    (match.mode === "buzzer" || match.mode === "career-paths") &&
    match.phase === "open" &&
    match.status === "active";
  const canReveal =
    match.mode === "career-paths" &&
    (match.phase === "open" || match.phase === "steal");
  const canAdvance = match.phase === "between";
  const bid = match.prompt_payload.bid ?? 0;
  const bidderId = match.prompt_payload.bidder_id ?? null;
  const canRaise = match.mode === "lies" && match.phase === "open";
  const canChallenge =
    canRaise && bid > 0 && bidderId !== null && bidderId !== youId;
  const canProve =
    canRaise && bid > 0 && bidderId !== null && bidderId === youId;
  const canPass =
    match.mode === "what-do-you-know" &&
    isAnswering &&
    (match.prompt_payload.passes?.[youId ?? ""] ?? 0) > 0;

  const crests = match.prompt_payload.crests ?? [];
  const promptDisplay = match.prompt_text;
  const timerSeconds = secondsLeft(match.phase_ends_at, nowMs);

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
      applyMatchSnapshot.current(next);
      setAnswer("");
      notifyPeers();
    } catch (err) {
      if (err instanceof MatchApiError && err.match) {
        applyMatchSnapshot.current(err.match);
      }
      setError(err instanceof Error ? err.message : "Match action failed.");
    } finally {
      setBusy(false);
    }
  }

  async function onLeaveMatch() {
    setBusy(true);
    setError(null);
    try {
      const session = loadPlayerSession();
      await leaveLobby(match.lobby_id, session.clientId);
      clearLobbyMembership();
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not leave match.");
      setBusy(false);
    }
  }

  let answerPlaceholder = "Type and lock in…";
  if (match.mode === "lies") {
    answerPlaceholder = "List answers separated by commas…";
  } else if (match.mode === "what-do-you-know") {
    answerPlaceholder = "Name one in the category…";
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
                {timerSeconds === null ? "" : ` · ${timerSeconds}s`}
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
              {promptDisplay}
              {match.mode === "buzzer" &&
              match.phase === "open" &&
              !match.prompt_payload.stream_complete ? (
                <span className="ml-1 inline-block animate-pulse text-white/35">
                  …
                </span>
              ) : null}
            </p>

            {match.mode === "career-paths" ? (
              <div className="mt-5 flex flex-wrap gap-2">
                {crests.map((crest) => (
                  <span
                    className="border border-white/20 bg-[#141820] px-3 py-2 text-xs font-semibold tracking-[0.12em] text-white uppercase"
                    key={crest}
                  >
                    {crest}
                  </span>
                ))}
              </div>
            ) : null}

            {match.mode === "lies" ? (
              <p className="mt-4 text-sm text-white/80">
                Bid{" "}
                <span className="font-semibold text-[var(--fifa-gold-1)]">
                  {bid}
                </span>
                {bidderId
                  ? ` · ${
                      match.players.find((player) => player.id === bidderId)
                        ?.display_name ?? "bidder"
                    }`
                  : " · waiting for a raise"}
              </p>
            ) : null}

            {match.mode === "what-do-you-know" ? (
              <div className="mt-4 flex flex-wrap gap-4 text-sm text-white/80">
                {match.players
                  .slice()
                  .sort((a, b) => a.seat - b.seat)
                  .map((player) => (
                    <span key={player.id}>
                      {player.display_name}:{" "}
                      <strong style={{ color: FIFA_COLORS.success }}>
                        {match.prompt_payload.lives?.[player.id] ?? 3} lives
                      </strong>
                      <span className="text-white/45">
                        {" "}
                        · {match.prompt_payload.passes?.[player.id] ?? 1} pass
                      </span>
                    </span>
                  ))}
              </div>
            ) : null}

            {isAnswering ? (
              <div className="mt-5 max-w-md">
                <FifaField
                  label={
                    match.mode === "lies" ? "Prove your bid" : "Your answer"
                  }
                  onChange={(event) => setAnswer(event.target.value)}
                  placeholder={answerPlaceholder}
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

            {canRaise ? (
              <FifaButton
                disabled={busy}
                onClick={() => void run(() => raiseMatchBid(match.id))}
                variant="ghost"
              >
                Raise bid
              </FifaButton>
            ) : null}

            {canChallenge ? (
              <FifaButton
                disabled={busy}
                onClick={() => void run(() => challengeMatchBid(match.id))}
                variant="solid"
              >
                Challenge
              </FifaButton>
            ) : null}

            {canProve ? (
              <FifaButton
                disabled={busy}
                onClick={() => void run(() => proveMatchBid(match.id))}
                variant="solid"
              >
                Prove it (30s)
              </FifaButton>
            ) : null}

            {canPass ? (
              <FifaButton
                disabled={busy}
                onClick={() => void run(() => passMatchTurn(match.id))}
                variant="ghost"
              >
                Pass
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

            {youId && match.status === "active" ? (
              <FifaButton
                disabled={busy}
                onClick={() => void onLeaveMatch()}
                variant="ghost"
              >
                {busy ? "Working…" : "Leave match"}
              </FifaButton>
            ) : null}

            {youId && match.status === "finished" ? (
              <FifaButton
                disabled={busy}
                onClick={() => router.push("/dashboard")}
                variant="ghost"
              >
                Back to lobby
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
            Live via Supabase Realtime
            {isConnected ? " · connected" : " · reconnecting…"}. Board state
            still loads through the signed-in match API (no answer keys on the
            wire).
          </p>
        </div>
      </Panel>
    </div>
  );
}

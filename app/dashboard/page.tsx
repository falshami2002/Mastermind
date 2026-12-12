"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import { Suspense, useCallback, useMemo, useState } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";
import { useLobbyRealtime } from "@/app/components/useLobbyRealtime";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { createLobby, joinLobby } from "@/lib/lobby-api";
import type { LobbyWithPlayers } from "@/lib/supabase/types";

type Mode = "create" | "join";

export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardFallback />}>
      <DashboardContent />
    </Suspense>
  );
}

function DashboardFallback() {
  return (
    <FifaShell active="play">
      <div className="py-16 text-center text-sm tracking-[0.16em] text-[var(--fifa-sub)] uppercase">
        Loading play menu…
      </div>
    </FifaShell>
  );
}

function DashboardContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const mode: Mode = searchParams.get("mode") === "join" ? "join" : "create";

  const setMode = useCallback(
    (next: Mode) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("mode", next);
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams]
  );

  const [displayName, setDisplayName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [activeLobby, setActiveLobby] = useState<LobbyWithPlayers | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    lobby,
    players,
    isConnected,
    error: realtimeError,
  } = useLobbyRealtime({
    lobbyId: activeLobby?.id ?? null,
    enabled: Boolean(activeLobby?.id),
    initialLobby: activeLobby,
  });

  const shownLobby = lobby ?? activeLobby;
  const playerCountLabel = useMemo(() => {
    if (!shownLobby) {
      return "";
    }
    const count = players.length || shownLobby.players.length;
    return `${count}/${shownLobby.max_players}`;
  }, [players.length, shownLobby]);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const next = await createLobby(displayName);
      setActiveLobby(next);
      setJoinCode(next.code);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not create lobby."
      );
    } finally {
      setBusy(false);
    }
  }

  async function onJoin(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const next = await joinLobby(joinCode, displayName);
      setActiveLobby(next);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not join lobby."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <FifaShell active="play">
      <header className="mb-6 pt-2">
        <p className="text-[11px] tracking-[0.2em] text-[var(--fifa-gold-1)] uppercase">
          Play menu
        </p>
        <h1 className="fifa-display mt-1 text-4xl text-white md:text-5xl">
          HEAD TO HEAD
        </h1>
        <p className="mt-2 max-w-xl text-sm text-[var(--fifa-sub)]">
          Set your name, create or join a lobby, then wait for the squad to
          fill.
        </p>
      </header>

      <div className="grid grid-cols-12 gap-5">
        <Panel className="col-span-12 lg:col-span-4" hoverLift={false}>
          <div className="flex flex-col gap-5 p-6 md:p-7">
            <div>
              <h2 className="fifa-display text-2xl tracking-[0.08em] text-white">
                PLAYER
              </h2>
              <p className="mt-1 text-sm text-[var(--fifa-sub)]">
                This name shows up in the live lobby list.
              </p>
            </div>
            <FifaField
              autoComplete="nickname"
              label="Display name"
              maxLength={24}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="e.g. Firas"
              value={displayName}
            />
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-4" hoverLift={false}>
          <div className="flex flex-col gap-5 p-6 md:p-7">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="fifa-display text-2xl tracking-[0.08em] text-white">
                  LOBBY
                </h2>
                <p className="mt-1 text-sm text-[var(--fifa-sub)]">
                  Create a room or enter a code.
                </p>
              </div>
              <div className="flex overflow-hidden border border-white/15">
                <button
                  className={`px-3 py-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase ${
                    mode === "create"
                      ? "bg-[var(--fifa-gold-1)] text-black"
                      : "bg-black/30 text-white/70 hover:text-white"
                  }`}
                  onClick={() => setMode("create")}
                  type="button"
                >
                  Create
                </button>
                <button
                  className={`px-3 py-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase ${
                    mode === "join"
                      ? "bg-[var(--fifa-gold-1)] text-black"
                      : "bg-black/30 text-white/70 hover:text-white"
                  }`}
                  onClick={() => setMode("join")}
                  type="button"
                >
                  Join
                </button>
              </div>
            </div>

            {mode === "create" ? (
              <form className="flex flex-col gap-4" onSubmit={onCreate}>
                <p className="text-sm text-[var(--fifa-sub)]">
                  Hosts get a shareable code after the lobby opens.
                </p>
                <FifaButton
                  disabled={busy || displayName.trim().length < 2}
                  type="submit"
                  variant="solid"
                >
                  {busy ? "Working…" : "Create lobby"}
                </FifaButton>
              </form>
            ) : (
              <form className="flex flex-col gap-4" onSubmit={onJoin}>
                <FifaField
                  className="tracking-[0.2em] uppercase"
                  label="Lobby code"
                  maxLength={8}
                  onChange={(event) =>
                    setJoinCode(event.target.value.toUpperCase())
                  }
                  placeholder="ABC123"
                  value={joinCode}
                />
                <FifaButton
                  disabled={
                    busy ||
                    displayName.trim().length < 2 ||
                    joinCode.trim().length < 4
                  }
                  type="submit"
                  variant="solid"
                >
                  {busy ? "Working…" : "Join lobby"}
                </FifaButton>
              </form>
            )}

            {formError ? (
              <p className="text-sm" style={{ color: FIFA_COLORS.danger }}>
                {formError}
              </p>
            ) : null}
          </div>
        </Panel>

        <Panel className="col-span-12 min-h-72 lg:col-span-4" hoverLift={false}>
          <div className="flex h-full flex-col gap-4 p-6 md:p-7">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="fifa-display text-2xl tracking-[0.08em] text-white">
                  SQUAD
                </h2>
                <p className="mt-1 text-sm text-[var(--fifa-sub)]">
                  Live roster via Realtime.
                </p>
              </div>
              {shownLobby ? (
                <span
                  className="border px-2 py-1 text-[11px] tracking-[0.16em] uppercase"
                  style={{
                    color: isConnected ? FIFA_COLORS.success : FIFA_COLORS.sub,
                    borderColor: isConnected
                      ? "rgba(91,211,154,0.45)"
                      : "rgba(255,255,255,0.15)",
                  }}
                >
                  {isConnected ? "Live" : "Idle"}
                </span>
              ) : null}
            </div>

            {shownLobby ? (
              <>
                <div className="flex flex-wrap gap-2 text-[11px] tracking-[0.14em] uppercase">
                  <span className="border border-white/20 px-2 py-1 text-[var(--fifa-gold-1)]">
                    {shownLobby.code}
                  </span>
                  <span className="border border-white/20 px-2 py-1 text-white/80">
                    {shownLobby.status}
                  </span>
                  <span className="border border-white/20 px-2 py-1 text-white/80">
                    {playerCountLabel} players
                  </span>
                </div>

                <ul className="mt-1 flex flex-col gap-2">
                  {(players.length ? players : shownLobby.players).map(
                    (player) => (
                      <li
                        className="flex items-center justify-between gap-3 border border-white/10 bg-black/25 px-3 py-2"
                        key={player.id}
                      >
                        <span className="font-semibold text-white">
                          {player.display_name}
                        </span>
                        {player.is_host ? (
                          <span className="bg-[var(--fifa-gold-1)] px-2 py-0.5 text-[10px] tracking-[0.16em] text-black uppercase">
                            Host
                          </span>
                        ) : null}
                      </li>
                    )
                  )}
                </ul>
              </>
            ) : (
              <p className="mt-4 text-sm text-white/45">
                Create or join a lobby to see players here.
              </p>
            )}

            {realtimeError ? (
              <p
                className="mt-auto text-sm"
                style={{ color: FIFA_COLORS.gold2 }}
              >
                {realtimeError}
              </p>
            ) : null}
          </div>
        </Panel>
      </div>
    </FifaShell>
  );
}

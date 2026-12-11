"use client";

import { useMemo, useState, type FormEvent } from "react";
import { createLobby, joinLobby } from "@/lib/lobby-api";
import { useLobbyRealtime } from "@/app/components/useLobbyRealtime";
import type { LobbyWithPlayers } from "@/lib/supabase/types";

export default function Dashboard() {
  const [displayName, setDisplayName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [activeLobby, setActiveLobby] = useState<LobbyWithPlayers | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { lobby, players, isConnected, error: realtimeError } = useLobbyRealtime({
    lobbyId: activeLobby?.id ?? null,
    enabled: Boolean(activeLobby?.id),
    initialLobby: activeLobby,
  });

  const shownLobby = lobby ?? activeLobby;
  const playerCountLabel = useMemo(() => {
    if (!shownLobby) return "";
    return `${players.length || shownLobby.players.length}/${shownLobby.max_players}`;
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
      setFormError(err instanceof Error ? err.message : "Could not create lobby.");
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
      setFormError(err instanceof Error ? err.message : "Could not join lobby.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="w-full min-h-screen max-w-screen bg-base-200 grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr] place-items-center">
      <div className="grid grid-rows-[auto_auto] col-start-1 h-full w-full box-border p-6 md:p-10 gap-6">
        <PlayerCard displayName={displayName} onDisplayNameChange={setDisplayName} />
        <QueueCard
          displayName={displayName}
          joinCode={joinCode}
          onJoinCodeChange={setJoinCode}
          busy={busy}
          error={formError}
          onCreate={onCreate}
          onJoin={onJoin}
        />
      </div>
      <div className="hidden lg:block divider divider-horizontal pt-10 pb-10" />
      <div className="grid grid-rows-1 lg:col-start-3 place-items-center h-full w-full p-6 md:p-10">
        <LobbyCard
          lobby={shownLobby}
          players={players.length ? players : shownLobby?.players ?? []}
          playerCountLabel={playerCountLabel}
          isConnected={isConnected}
          realtimeError={realtimeError}
        />
      </div>
    </div>
  );
}

function PlayerCard({
  displayName,
  onDisplayNameChange,
}: {
  displayName: string;
  onDisplayNameChange: (value: string) => void;
}) {
  return (
    <div className="card bg-base-100 shadow-sm w-full">
      <div className="card-body gap-3">
        <h2 className="card-title">Player</h2>
        <p className="text-sm opacity-70">
          Pick a display name used when you create or join a lobby.
        </p>
        <label className="form-control w-full">
          <span className="label-text mb-1">Display name</span>
          <input
            className="input input-bordered w-full"
            value={displayName}
            onChange={(event) => onDisplayNameChange(event.target.value)}
            placeholder="e.g. Firas"
            maxLength={24}
          />
        </label>
      </div>
    </div>
  );
}

function QueueCard({
  displayName,
  joinCode,
  onJoinCodeChange,
  busy,
  error,
  onCreate,
  onJoin,
}: {
  displayName: string;
  joinCode: string;
  onJoinCodeChange: (value: string) => void;
  busy: boolean;
  error: string | null;
  onCreate: (event: FormEvent) => void;
  onJoin: (event: FormEvent) => void;
}) {
  const disabled = busy || displayName.trim().length < 2;

  return (
    <div className="card bg-base-100 shadow-sm w-full">
      <div className="card-body gap-4">
        <h2 className="card-title">Lobby queue</h2>
        <p className="text-sm opacity-70">
          Backed by Supabase once env vars are set. Without them, actions return a clear
          configuration error.
        </p>

        <form className="flex flex-col gap-3" onSubmit={onCreate}>
          <button className="btn btn-primary" type="submit" disabled={disabled}>
            {busy ? "Working…" : "Create lobby"}
          </button>
        </form>

        <div className="divider my-0">or</div>

        <form className="flex flex-col gap-3" onSubmit={onJoin}>
          <label className="form-control w-full">
            <span className="label-text mb-1">Lobby code</span>
            <input
              className="input input-bordered w-full uppercase tracking-widest"
              value={joinCode}
              onChange={(event) => onJoinCodeChange(event.target.value.toUpperCase())}
              placeholder="ABC123"
              maxLength={8}
            />
          </label>
          <button className="btn btn-neutral" type="submit" disabled={disabled || joinCode.trim().length < 4}>
            {busy ? "Working…" : "Join lobby"}
          </button>
        </form>

        {error ? <p className="text-error text-sm">{error}</p> : null}
      </div>
    </div>
  );
}

function LobbyCard({
  lobby,
  players,
  playerCountLabel,
  isConnected,
  realtimeError,
}: {
  lobby: LobbyWithPlayers | null;
  players: LobbyWithPlayers["players"];
  playerCountLabel: string;
  isConnected: boolean;
  realtimeError: string | null;
}) {
  return (
    <div className="card bg-base-100 shadow-sm h-full w-full min-h-72">
      <div className="card-body gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="card-title">Active lobby</h2>
            <p className="text-sm opacity-70">
              Live player list via Supabase Realtime.
            </p>
          </div>
          {lobby ? (
            <span className={`badge ${isConnected ? "badge-success" : "badge-ghost"}`}>
              {isConnected ? "live" : "idle"}
            </span>
          ) : null}
        </div>

        {!lobby ? (
          <p className="opacity-60">Create or join a lobby to see players here.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-2 text-sm">
              <span className="badge badge-outline tracking-widest">{lobby.code}</span>
              <span className="badge badge-outline">{lobby.status}</span>
              <span className="badge badge-outline">{playerCountLabel} players</span>
            </div>
            <ul className="menu bg-base-200 rounded-box w-full">
              {players.map((player) => (
                <li key={player.id}>
                  <span className="justify-between">
                    {player.display_name}
                    {player.is_host ? <span className="badge badge-primary badge-sm">host</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}

        {realtimeError ? <p className="text-warning text-sm">{realtimeError}</p> : null}
      </div>
    </div>
  );
}

"use client";

import HCaptcha from "@hcaptcha/react-hcaptcha";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";
import { useAuthUser } from "@/app/components/useAuthUser";
import { useLobbyRealtime } from "@/app/components/useLobbyRealtime";
import { useMatchmakingRealtime } from "@/app/components/useMatchmakingRealtime";
import { FIFA_COLORS } from "@/app/theme/fifa";
import type { GameModeId } from "@/lib/game-modes";
import { GAME_MODES } from "@/lib/game-modes";
import { normalizeLobbyCode } from "@/lib/lobbies";
import {
  createLobby,
  getLobby,
  getMyActiveLobby,
  joinLobby,
  leaveLobby,
} from "@/lib/lobby-api";
import { buildLobbyShareUrl, copyText } from "@/lib/lobby-share";
import { getActiveMatchForLobby, startMatch } from "@/lib/match-api";
import {
  cancelMatchmaking,
  castModeVote,
  enqueueMatchmaking,
  getMatchmakingStatus,
  setSeriesModes,
} from "@/lib/matchmaking-api";
import {
  modeDisplayName,
  nextQueuedMode,
  parseSeriesModes,
  seriesLabel,
  togglePlaylistMode,
} from "@/lib/mode-votes";
import type { PlayerSession } from "@/lib/player-session";
import {
  clearLobbyMembership,
  loadPlayerSession,
  membershipFromLobby,
  updatePlayerSession,
} from "@/lib/player-session";
import { seedDisplayNameIfEmpty } from "@/lib/player-session-seed";
import { ensurePlaySession } from "@/lib/supabase/ensure-play-session";
import {
  getHcaptchaSiteKey,
  isCaptchaRequiredError,
  resetHcaptcha,
} from "@/lib/supabase/hcaptcha";
import type { LobbyWithPlayers } from "@/lib/supabase/types";

type PlayPath = "find" | "friend";
type FriendMode = "create" | "join";

const LOBBY_GONE_RE = /not found|404/iu;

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
  const codeFromUrl = normalizeLobbyCode(searchParams.get("code") ?? "");
  const pathFromUrl = searchParams.get("path");
  const playPath: PlayPath =
    pathFromUrl === "friend" || codeFromUrl.length >= 4 ? "friend" : "find";
  const friendMode: FriendMode =
    searchParams.get("mode") === "join" || codeFromUrl.length >= 4
      ? "join"
      : "create";
  const {
    user,
    loading: authLoading,
    displayName: authDisplayName,
    canPlay,
  } = useAuthUser();
  const [guestBootError, setGuestBootError] = useState<string | null>(null);
  const [awaitingGuestCaptcha, setAwaitingGuestCaptcha] = useState(false);
  const [guestCaptchaBusy, setGuestCaptchaBusy] = useState(false);
  const guestCaptcha = useRef<HCaptcha>(null);
  const hcaptchaSiteKey = getHcaptchaSiteKey();

  const setPlayPath = useCallback(
    (next: PlayPath) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("path", next);
      if (next === "find") {
        params.delete("mode");
        params.delete("code");
      } else if (!params.get("mode")) {
        params.set("mode", "create");
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams]
  );

  const setFriendMode = useCallback(
    (next: FriendMode) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("path", "friend");
      params.set("mode", next);
      if (next === "create") {
        params.delete("code");
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, {
        scroll: false,
      });
    },
    [pathname, router, searchParams]
  );

  const [session, setSession] = useState<PlayerSession | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [joinCode, setJoinCode] = useState(codeFromUrl);
  const [activeLobby, setActiveLobby] = useState<LobbyWithPlayers | null>(null);
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [selectedMode, setSelectedMode] = useState<GameModeId>("buzzer");
  const [playlistDraft, setPlaylistDraft] = useState<GameModeId[]>([]);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [queueWaiting, setQueueWaiting] = useState(false);
  // Bumped on each restore start and on leave so stale getLobby results are ignored.
  const restoreGenerationRef = useRef(0);
  // Bumped when Find match / cancel starts so stale status reads cannot clear a newer wait.
  const queueStatusGenerationRef = useRef(0);

  const restoreSession = useCallback(async () => {
    if (authLoading) {
      return;
    }

    const generation = ++restoreGenerationRef.current;
    let current = loadPlayerSession();
    if (generation !== restoreGenerationRef.current) {
      return;
    }

    setSession(current);
    setDisplayName(current.displayName);
    setFormError(null);

    // Signed out: keep local membership for after sign-in, but never show a seat.
    if (!user) {
      setActiveLobby(null);
      setRestoring(false);
      return;
    }

    // Account switch — drop the other account's local seat claim.
    if (current.lobby && current.userId && current.userId !== user.id) {
      current = clearLobbyMembership();
      if (generation !== restoreGenerationRef.current) {
        return;
      }
      setSession(current);
    }

    setRestoring(true);
    try {
      let lobby: LobbyWithPlayers | null = null;
      let preferredPlayerId: string | null =
        current.lobby && current.userId === user.id
          ? current.lobby.playerId
          : null;

      if (current.lobby && current.userId === user.id) {
        try {
          lobby = await getLobby(current.lobby.code);
          if (generation !== restoreGenerationRef.current) {
            return;
          }
          const localMembership = membershipFromLobby(
            lobby,
            current.lobby.playerId
          );
          if (!localMembership) {
            lobby = null;
            preferredPlayerId = null;
          }
        } catch (err) {
          if (generation !== restoreGenerationRef.current) {
            return;
          }
          const message = err instanceof Error ? err.message : "";
          if (!LOBBY_GONE_RE.test(message)) {
            throw err;
          }
          lobby = null;
          preferredPlayerId = null;
        }
      }

      // Auth is source of truth when local cache is missing or stale.
      if (!lobby) {
        lobby = await getMyActiveLobby();
        if (generation !== restoreGenerationRef.current) {
          return;
        }
      }

      if (generation !== restoreGenerationRef.current) {
        return;
      }

      if (!lobby) {
        const cleared = clearLobbyMembership();
        setSession(cleared);
        setActiveLobby(null);
        // Resume an in-progress Find match wait across refresh.
        try {
          const status = await getMatchmakingStatus();
          if (generation !== restoreGenerationRef.current) {
            return;
          }
          if (status.lobby) {
            const matched = membershipFromLobby(
              status.lobby,
              status.lobby.your_player_id
            );
            if (matched) {
              setSession(
                updatePlayerSession({
                  displayName: current.displayName,
                  userId: user.id,
                  lobby: matched,
                })
              );
              setActiveLobby(status.lobby);
              setQueueWaiting(false);
              setJoinCode(status.lobby.code);
              return;
            }
          }
          setQueueWaiting(Boolean(status.waiting));
        } catch {
          setQueueWaiting(false);
        }
        return;
      }

      const membership = membershipFromLobby(
        lobby,
        lobby.your_player_id ?? preferredPlayerId
      );
      if (!membership) {
        const cleared = clearLobbyMembership();
        setSession(cleared);
        setActiveLobby(null);
        return;
      }

      const next = updatePlayerSession({
        displayName: current.displayName,
        userId: user.id,
        lobby: membership,
      });
      setSession(next);
      setActiveLobby(lobby);
      setQueueWaiting(false);
      const restoredCode = lobby.code;
      setJoinCode((prev) =>
        normalizeLobbyCode(prev).length >= 4 ? prev : restoredCode
      );
    } catch (err) {
      if (generation !== restoreGenerationRef.current) {
        return;
      }
      const message = err instanceof Error ? err.message : "";
      setFormError(
        message ||
          "Could not restore your lobby. Retry or leave to free your seat."
      );
    } finally {
      if (generation === restoreGenerationRef.current) {
        setRestoring(false);
      }
    }
  }, [authLoading, user]);

  useEffect(() => {
    void restoreSession();
    return () => {
      restoreGenerationRef.current += 1;
    };
  }, [restoreSession]);

  useEffect(() => {
    if (codeFromUrl.length >= 4) {
      setJoinCode(codeFromUrl);
    }
  }, [codeFromUrl]);

  useEffect(() => {
    if (!authDisplayName) {
      return;
    }
    seedDisplayNameIfEmpty(authDisplayName);
    setDisplayName((current) =>
      current.trim().length >= 2 ? current : authDisplayName
    );
  }, [authDisplayName]);

  const realtime = useLobbyRealtime({
    lobbyId: activeLobby?.id ?? null,
    lobbyCode: activeLobby?.code ?? null,
    enabled: Boolean(activeLobby?.id && activeLobby.code),
    initialLobby: activeLobby,
  });
  const { lobby, players, error: realtimeError, notifyLobby } = realtime;
  const realtimeLive = realtime.isConnected;

  // Only show roster while we still claim an active membership — avoids
  // rebinding to a stale Realtime snapshot after leave.
  const shownLobby = activeLobby ? (lobby ?? activeLobby) : null;

  const lobbyIdForMatch = shownLobby?.id ?? null;
  const lobbyStatusForMatch = shownLobby?.status ?? null;

  useEffect(() => {
    if (!(canPlay && lobbyIdForMatch)) {
      setActiveMatchId(null);
      return;
    }
    // Guests learn about a started match when realtime flips status to in_progress.
    if (lobbyStatusForMatch === "closed") {
      setActiveMatchId(null);
      return;
    }
    let cancelled = false;
    void getActiveMatchForLobby(lobbyIdForMatch)
      .then((match) => {
        if (!cancelled) {
          setActiveMatchId(match?.status === "active" ? match.id : null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setActiveMatchId(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [lobbyIdForMatch, lobbyStatusForMatch, canPlay]);

  useEffect(() => {
    // Only follow a live match while this dashboard still claims the lobby seat.
    if (activeMatchId && lobbyIdForMatch) {
      router.replace(`/match/${activeMatchId}`);
    }
  }, [activeMatchId, lobbyIdForMatch, router]);

  useEffect(() => {
    if (!(canPlay && lobbyIdForMatch) || activeMatchId) {
      return;
    }
    if (lobbyStatusForMatch === "closed") {
      return;
    }
    // Broadcast is the live path. This slow check still finds a started match
    // if the lobby status refresh fails or stays stale.
    let cancelled = false;
    const checkActiveMatch = () => {
      if (document.visibilityState === "hidden") {
        return;
      }
      void getActiveMatchForLobby(lobbyIdForMatch)
        .then((match) => {
          if (!cancelled && match?.status === "active" && match.id) {
            setActiveMatchId(match.id);
          }
        })
        .catch(() => {
          /* next slow check will retry */
        });
    };
    const timer = window.setInterval(checkActiveMatch, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [activeMatchId, canPlay, lobbyIdForMatch, lobbyStatusForMatch]);

  const refreshMatchmakingStatus = useCallback(async () => {
    if (!(canPlay && queueWaiting && !activeLobby)) {
      return;
    }
    const generation = queueStatusGenerationRef.current;
    try {
      const status = await getMatchmakingStatus();
      // Drop results from before Find match / cancel / leave bumped generation.
      // Cancel reconciles its own fresh status read after that bump.
      if (generation !== queueStatusGenerationRef.current) {
        return;
      }
      if (status.lobby) {
        const membership = membershipFromLobby(
          status.lobby,
          status.lobby.your_player_id
        );
        if (!membership) {
          return;
        }
        // Invalidate peers that might still apply waiting:true after we seat.
        queueStatusGenerationRef.current += 1;
        setSession(
          updatePlayerSession({
            displayName,
            userId: user?.id ?? null,
            lobby: membership,
          })
        );
        setActiveLobby(status.lobby);
        setQueueWaiting(false);
        setJoinCode(status.lobby.code);
        return;
      }
      if (generation !== queueStatusGenerationRef.current) {
        return;
      }
      // Status is read under the same queue lock as enqueue, so waiting:false
      // with no lobby means we are truly not queued (e.g. cancelled).
      setQueueWaiting(status.waiting);
    } catch {
      /* keep waiting; Realtime / fallback will retry */
    }
  }, [activeLobby, displayName, queueWaiting, canPlay, user?.id]);

  useMatchmakingRealtime({
    userId: user?.id ?? null,
    enabled: Boolean(canPlay && queueWaiting && !activeLobby),
    onRefresh: refreshMatchmakingStatus,
  });

  const roster = players.length ? players : (shownLobby?.players ?? []);

  const you = useMemo(() => {
    if (!(session?.lobby && shownLobby)) {
      return null;
    }
    return (
      roster.find((player) => player.id === session.lobby?.playerId) ?? null
    );
  }, [roster, session, shownLobby]);

  const modeVotes = shownLobby?.mode_votes ?? {};
  const queuedModes = shownLobby?.queued_modes ?? [];
  const seriesIndex = shownLobby?.series_index ?? 0;
  const seriesScores = shownLobby?.series_scores ?? {};
  const needsSuddenDeath = Boolean(shownLobby?.needs_sudden_death);
  const isPlaylistLobby = shownLobby?.series_style !== "votes";
  const myVote = you ? modeVotes[you.id] : undefined;
  const nextMode = nextQueuedMode(queuedModes, seriesIndex, needsSuddenDeath);
  const seriesText = seriesLabel({
    queuedModes,
    seriesIndex,
    needsSuddenDeath,
  });
  const canStartNext = Boolean(you?.is_host && nextMode && !activeMatchId);
  const seriesComplete =
    queuedModes.length >= 1 &&
    seriesIndex >= queuedModes.length &&
    !needsSuddenDeath;
  const canEditModes =
    !needsSuddenDeath && (seriesIndex === 0 || seriesComplete);

  let voteButtonLabel = "Lock in vote";
  if (busy) {
    voteButtonLabel = "Saving…";
  } else if (myVote && !seriesComplete) {
    voteButtonLabel = `Update vote (${modeDisplayName(myVote)})`;
  }

  let startButtonLabel = `Start ${modeDisplayName(nextMode ?? "")}`;
  if (busy) {
    startButtonLabel = "Starting…";
  } else if (needsSuddenDeath) {
    startButtonLabel = "Start sudden death";
  }

  useEffect(() => {
    if (!(shownLobby && isPlaylistLobby && canEditModes)) {
      return;
    }
    setPlaylistDraft(parseSeriesModes(shownLobby.queued_modes));
  }, [canEditModes, isPlaylistLobby, shownLobby]);

  useEffect(() => {
    if (!(session?.lobby && shownLobby && activeLobby)) {
      return;
    }
    if (shownLobby.status === "closed") {
      const cleared = clearLobbyMembership();
      setSession(cleared);
      setActiveLobby(null);
      return;
    }

    const membership = membershipFromLobby(shownLobby, session.lobby.playerId);
    if (!membership) {
      const cleared = clearLobbyMembership();
      setSession(cleared);
      setActiveLobby(null);
      return;
    }

    if (
      session.lobby.playerId !== membership.playerId ||
      session.lobby.isHost !== membership.isHost ||
      session.lobby.code !== membership.code
    ) {
      setSession(updatePlayerSession({ lobby: membership }));
    }
  }, [activeLobby, session, shownLobby]);

  const playerCountLabel = useMemo(() => {
    if (!shownLobby) {
      return "";
    }
    return `${roster.length}/${shownLobby.max_players}`;
  }, [roster.length, shownLobby]);

  function persistName(name: string) {
    setDisplayName(name);
    if (session) {
      setSession(updatePlayerSession({ displayName: name }));
    }
  }

  // Saved membership without a live lobby (failed restore) — block create/join
  // until the player retries or leaves so the old seat is not orphaned.
  const pendingMembership = Boolean(
    canPlay && session?.lobby && !activeLobby && !restoring
  );
  const hasMembership = Boolean(canPlay && (activeLobby || session?.lobby));

  // Guests play via anonymous Auth (no email). Enable Anonymous sign-ins in Supabase.
  // ensurePlaySession re-applies any local session so useAuthUser gets an event.
  // With hosted CAPTCHA, anonymous boot waits for hCaptcha below.
  useEffect(() => {
    if (authLoading || user) {
      setGuestBootError(null);
      setAwaitingGuestCaptcha(false);
      return;
    }
    let cancelled = false;
    void ensurePlaySession()
      .then(() => {
        if (!cancelled) {
          setAwaitingGuestCaptcha(false);
          setGuestBootError(null);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        if (isCaptchaRequiredError(err)) {
          setAwaitingGuestCaptcha(true);
          setGuestBootError(null);
          return;
        }
        setGuestBootError(
          err instanceof Error ? err.message : "Could not start as guest."
        );
      });
    return () => {
      cancelled = true;
    };
  }, [authLoading, user]);

  // Guest has no form submit — run Auth from onVerify, then resetCaptcha (docs).
  async function onGuestCaptchaVerify(captchaToken: string) {
    setGuestCaptchaBusy(true);
    setGuestBootError(null);
    try {
      await ensurePlaySession(captchaToken);
      resetHcaptcha(guestCaptcha.current);
      setAwaitingGuestCaptcha(false);
    } catch (err: unknown) {
      resetHcaptcha(guestCaptcha.current);
      setGuestBootError(
        err instanceof Error ? err.message : "Could not start as guest."
      );
      setAwaitingGuestCaptcha(true);
    } finally {
      setGuestCaptchaBusy(false);
    }
  }

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    if (!(session && canPlay) || hasMembership) {
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const next = await createLobby(displayName, session.clientId, 2);
      const membership = membershipFromLobby(next, next.your_player_id);
      if (!membership) {
        throw new Error(
          "Created lobby but could not identify your player row."
        );
      }
      setSession(
        updatePlayerSession({
          displayName,
          userId: user?.id ?? null,
          lobby: membership,
        })
      );
      setActiveLobby(next);
      setJoinCode(next.code);
      notifyLobby();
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
    if (!(session && canPlay) || hasMembership) {
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const next = await joinLobby(joinCode, displayName, session.clientId);
      const membership = membershipFromLobby(next, next.your_player_id);
      if (!membership) {
        throw new Error("Joined lobby but could not identify your player row.");
      }
      setSession(
        updatePlayerSession({
          displayName,
          userId: user?.id ?? null,
          lobby: membership,
        })
      );
      setActiveLobby(next);
      setJoinCode(next.code);
      notifyLobby();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not join lobby."
      );
    } finally {
      setBusy(false);
    }
  }

  async function onLeave() {
    const lobbyId = activeLobby?.id ?? session?.lobby?.id;
    if (!(session && canPlay)) {
      setFormError("Sign in to leave this lobby.");
      return;
    }
    // Invalidate any in-flight restore before clearing membership.
    restoreGenerationRef.current += 1;
    setRestoring(false);
    setBusy(true);
    setFormError(null);
    setShareStatus(null);
    try {
      if (queueWaiting) {
        queueStatusGenerationRef.current += 1;
        await cancelMatchmaking();
        setQueueWaiting(false);
      }
      // If we matched while canceling the queue, leave that lobby too.
      let leaveId = lobbyId ?? undefined;
      if (!leaveId) {
        const seated = await getMyActiveLobby();
        leaveId = seated?.id;
      }
      if (leaveId) {
        await leaveLobby(leaveId, session.clientId);
        notifyLobby();
      }
      const cleared = clearLobbyMembership();
      setSession(cleared);
      setActiveLobby(null);
      setActiveMatchId(null);
      if (codeFromUrl.length >= 4) {
        setJoinCode(codeFromUrl);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not leave lobby."
      );
    } finally {
      setBusy(false);
    }
  }

  async function onStartMatch() {
    if (!(shownLobby && session && you?.is_host)) {
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const match = await startMatch(shownLobby.id);
      setActiveMatchId(match.id);
      notifyLobby();
      router.push(`/match/${match.id}`);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not start match."
      );
    } finally {
      setBusy(false);
    }
  }

  async function applyMatchedLobby(next: LobbyWithPlayers) {
    const membership = membershipFromLobby(next, next.your_player_id);
    if (!membership) {
      throw new Error("Matched but could not identify your player row.");
    }
    // Drop in-flight status reads that could set waiting:true after we seat.
    queueStatusGenerationRef.current += 1;
    setSession(
      updatePlayerSession({
        displayName,
        userId: user?.id ?? null,
        lobby: membership,
      })
    );
    setActiveLobby(next);
    setQueueWaiting(false);
    setJoinCode(next.code);
  }

  async function onFindMatch() {
    if (!(session && canPlay) || hasMembership || busy) {
      return;
    }
    // Invalidate in-flight waiting:false from a prior cancel / DELETE wake.
    // Always apply this enqueue's own result (busy prevents overlapping finds).
    queueStatusGenerationRef.current += 1;
    setBusy(true);
    setFormError(null);
    try {
      const result = await enqueueMatchmaking(displayName, session.clientId);
      if (result.lobby) {
        await applyMatchedLobby(result.lobby);
      } else {
        setQueueWaiting(true);
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not find a match."
      );
      setQueueWaiting(false);
    } finally {
      setBusy(false);
    }
  }

  async function onCancelQueue() {
    if (!canPlay || busy) {
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      await cancelMatchmaking();
      // Partner may have seated us between the status wake and this cancel.
      let seated: LobbyWithPlayers | null = null;
      try {
        const status = await getMatchmakingStatus();
        seated = status.lobby;
      } catch {
        try {
          seated = await getMyActiveLobby();
        } catch {
          seated = null;
        }
      }
      if (seated) {
        await applyMatchedLobby(seated);
        return;
      }
      // Confirmed not seated — invalidate stale waiting:true refreshes, then leave UI.
      queueStatusGenerationRef.current += 1;
      setQueueWaiting(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not leave the queue."
      );
    } finally {
      setBusy(false);
    }
  }

  async function onCastVote() {
    if (!(shownLobby && session && you && canPlay)) {
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const next = await castModeVote(shownLobby.id, selectedMode);
      setActiveLobby(next);
      notifyLobby();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not save mode vote."
      );
    } finally {
      setBusy(false);
    }
  }

  async function onSavePlaylist() {
    if (!(shownLobby && session && you && canPlay)) {
      return;
    }
    if (playlistDraft.length < 1) {
      setFormError("Pick at least one game mode.");
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const next = await setSeriesModes(shownLobby.id, playlistDraft);
      setActiveLobby(next);
      setPlaylistDraft(parseSeriesModes(next.queued_modes));
      notifyLobby();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Could not save series modes."
      );
    } finally {
      setBusy(false);
    }
  }

  async function onCopyCode() {
    if (!shownLobby) {
      return;
    }
    setShareStatus(null);
    try {
      const ok = await copyText(shownLobby.code);
      setShareStatus(ok ? "Code copied." : "Could not copy code.");
    } catch {
      setShareStatus("Could not copy code.");
    }
  }

  async function onCopyLink() {
    if (!shownLobby) {
      return;
    }
    setShareStatus(null);
    try {
      const url = buildLobbyShareUrl(shownLobby.code, window.location.origin);
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function"
      ) {
        try {
          await navigator.share({
            title: "Join my Mastermind lobby",
            text: `Lobby code ${shownLobby.code}`,
            url,
          });
          setShareStatus("Share sheet opened.");
          return;
        } catch (err) {
          // User cancel — fall through to clipboard.
          if (err instanceof DOMException && err.name === "AbortError") {
            return;
          }
        }
      }
      const ok = await copyText(url);
      setShareStatus(ok ? "Invite link copied." : "Could not copy link.");
    } catch {
      setShareStatus("Could not copy link.");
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
          Find a match or invite a friend.
        </p>
        <p className="mt-3 text-xs tracking-[0.14em] uppercase">
          <Link
            className="text-[var(--fifa-gold-1)] hover:underline"
            href="/modes"
          >
            Browse game modes
          </Link>
          <span className="mx-2 text-white/25">·</span>
          <Link
            className="text-[var(--fifa-gold-1)] hover:underline"
            href="/profile"
          >
            Profile / form
          </Link>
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
                Name shown in lobbies.
              </p>
            </div>
            <FifaField
              autoComplete="nickname"
              disabled={Boolean(activeLobby) || restoring}
              label="Display name"
              maxLength={24}
              onChange={(event) => persistName(event.target.value)}
              placeholder="Guest4821"
              value={displayName}
            />
          </div>
        </Panel>

        <Panel className="col-span-12 lg:col-span-4" hoverLift={false}>
          <div className="flex flex-col gap-5 p-6 md:p-7">
            <div className="flex flex-col gap-3">
              <div>
                <h2 className="fifa-display text-2xl tracking-[0.08em] text-white">
                  LOBBY
                </h2>
                <p className="mt-1 text-sm text-[var(--fifa-sub)]">
                  {(() => {
                    if (activeLobby) {
                      return "You are in a lobby. Leave to find or invite again.";
                    }
                    if (queueWaiting) {
                      return "Searching the shared queue…";
                    }
                    if (pendingMembership) {
                      return `Saved seat in ${session?.lobby?.code ?? "lobby"} could not be restored.`;
                    }
                    if (!canPlay) {
                      if (guestBootError) {
                        return "Could not start as guest.";
                      }
                      if (awaitingGuestCaptcha) {
                        return "Verify to play as guest.";
                      }
                      return "Getting ready…";
                    }
                    return "Find a match or invite a friend.";
                  })()}
                </p>
              </div>
              {hasMembership || queueWaiting || !canPlay ? null : (
                <div className="flex overflow-hidden border border-white/15">
                  <button
                    className={`flex-1 px-3 py-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase ${
                      playPath === "find"
                        ? "bg-[var(--fifa-gold-1)] text-black"
                        : "bg-black/30 text-white/70 hover:text-white"
                    }`}
                    onClick={() => setPlayPath("find")}
                    type="button"
                  >
                    Find match
                  </button>
                  <button
                    className={`flex-1 px-3 py-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase ${
                      playPath === "friend"
                        ? "bg-[var(--fifa-gold-1)] text-black"
                        : "bg-black/30 text-white/70 hover:text-white"
                    }`}
                    onClick={() => setPlayPath("friend")}
                    type="button"
                  >
                    Play a friend
                  </button>
                </div>
              )}
              {playPath === "friend" &&
              !(hasMembership || queueWaiting || !canPlay) ? (
                <div className="flex overflow-hidden border border-white/15">
                  <button
                    className={`flex-1 px-3 py-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase ${
                      friendMode === "create"
                        ? "bg-[var(--fifa-gold-1)] text-black"
                        : "bg-black/30 text-white/70 hover:text-white"
                    }`}
                    onClick={() => setFriendMode("create")}
                    type="button"
                  >
                    Create
                  </button>
                  <button
                    className={`flex-1 px-3 py-1.5 text-[11px] font-semibold tracking-[0.14em] uppercase ${
                      friendMode === "join"
                        ? "bg-[var(--fifa-gold-1)] text-black"
                        : "bg-black/30 text-white/70 hover:text-white"
                    }`}
                    onClick={() => setFriendMode("join")}
                    type="button"
                  >
                    Join
                  </button>
                </div>
              ) : null}
            </div>

            {authLoading ||
            !(
              canPlay ||
              guestBootError ||
              awaitingGuestCaptcha ||
              activeLobby
            ) ? (
              <p className="text-sm text-[var(--fifa-sub)]">Getting ready…</p>
            ) : null}

            {awaitingGuestCaptcha && !canPlay ? (
              <div className="flex flex-col gap-2">
                <p className="text-sm text-[var(--fifa-sub)]">
                  {guestCaptchaBusy
                    ? "Starting guest session…"
                    : "Complete the check to play as guest."}
                </p>
                <div className="flex justify-center">
                  <HCaptcha
                    onVerify={(token) => {
                      void onGuestCaptchaVerify(token);
                    }}
                    ref={guestCaptcha}
                    sitekey={hcaptchaSiteKey}
                  />
                </div>
              </div>
            ) : null}

            {guestBootError ? (
              <p className="text-sm text-[var(--fifa-danger)]">
                {guestBootError}
              </p>
            ) : null}

            {activeLobby ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-[var(--fifa-sub)]">
                  {you?.is_host ? "You are host." : "You are in this lobby."}
                </p>
                <FifaButton
                  disabled={busy || restoring || !canPlay}
                  onClick={() => void onLeave()}
                  type="button"
                  variant="ghost"
                >
                  {busy ? "Working…" : "Leave lobby"}
                </FifaButton>
              </div>
            ) : null}

            {pendingMembership && canPlay ? (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-[var(--fifa-sub)]">
                  Retry to rejoin, or leave so your seat is freed before
                  creating or joining another lobby.
                </p>
                <FifaButton
                  disabled={busy || restoring}
                  onClick={() => void restoreSession()}
                  type="button"
                  variant="solid"
                >
                  {restoring ? "Working…" : "Retry restore"}
                </FifaButton>
                <FifaButton
                  disabled={busy || restoring}
                  onClick={() => void onLeave()}
                  type="button"
                  variant="ghost"
                >
                  {busy ? "Working…" : "Leave saved lobby"}
                </FifaButton>
              </div>
            ) : null}

            {canPlay &&
            !(hasMembership || restoring || queueWaiting) &&
            playPath === "find" ? (
              <div className="flex flex-col gap-4">
                <p className="text-sm text-[var(--fifa-sub)]">
                  Join the shared queue. When someone else is waiting, you both
                  land in a 2-seat lobby — then each pick a mode.
                </p>
                <FifaButton
                  disabled={busy || displayName.trim().length < 2}
                  onClick={() => void onFindMatch()}
                  type="button"
                  variant="solid"
                >
                  {busy ? "Working…" : "Find match"}
                </FifaButton>
              </div>
            ) : null}

            {canPlay && queueWaiting && !activeLobby ? (
              <div className="flex flex-col gap-4">
                <p className="text-sm text-[var(--fifa-sub)]">
                  Waiting for an opponent…
                </p>
                <FifaButton
                  disabled={busy}
                  onClick={() => void onCancelQueue()}
                  type="button"
                  variant="ghost"
                >
                  {busy ? "Working…" : "Cancel"}
                </FifaButton>
              </div>
            ) : null}

            {canPlay &&
            !(hasMembership || restoring || queueWaiting) &&
            playPath === "friend" &&
            friendMode === "create" ? (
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
            ) : null}

            {canPlay &&
            !(hasMembership || restoring || queueWaiting) &&
            playPath === "friend" &&
            friendMode === "join" ? (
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
            ) : null}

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
                    color: realtimeLive ? FIFA_COLORS.success : FIFA_COLORS.sub,
                    borderColor: realtimeLive
                      ? "rgba(91,211,154,0.45)"
                      : "rgba(255,255,255,0.15)",
                  }}
                >
                  {realtimeLive ? "Live" : "Idle"}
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

                <div className="flex flex-wrap gap-2">
                  <FifaButton
                    disabled={busy}
                    onClick={() => void onCopyCode()}
                    type="button"
                    variant="ghost"
                  >
                    Copy code
                  </FifaButton>
                  <FifaButton
                    disabled={busy}
                    onClick={() => void onCopyLink()}
                    type="button"
                    variant="solid"
                  >
                    Share link
                  </FifaButton>
                </div>
                {shareStatus ? (
                  <p className="text-xs tracking-[0.08em] text-[var(--fifa-gold-1)] uppercase">
                    {shareStatus}
                  </p>
                ) : null}

                {activeMatchId ? (
                  <Link
                    className="inline-flex items-center justify-center border border-[var(--fifa-gold-1)] bg-[var(--fifa-gold-1)] px-4 py-2 text-xs font-semibold tracking-[0.14em] text-black uppercase"
                    href={`/match/${activeMatchId}`}
                  >
                    Resume match
                  </Link>
                ) : null}

                {roster.length === 2 && !activeMatchId ? (
                  <div className="flex flex-col gap-3 border border-white/10 bg-black/20 p-3">
                    {seriesText ? (
                      <p className="text-xs tracking-[0.08em] text-[var(--fifa-gold-1)] uppercase">
                        {seriesText}
                      </p>
                    ) : (
                      <p className="text-xs text-white/55">
                        {isPlaylistLobby
                          ? "Pick any modes to include. You play them in order. A points tie → sudden-death Buzzer until someone scores."
                          : "Each player votes for one mode. You play both in join order. A points tie → sudden-death Buzzer until someone scores."}
                      </p>
                    )}

                    {Object.keys(seriesScores).length > 0 ? (
                      <p className="text-[11px] tracking-[0.12em] text-white/55 uppercase">
                        Series points{" "}
                        {roster
                          .map(
                            (player) =>
                              `${player.display_name} ${seriesScores[player.id] ?? 0}`
                          )
                          .join(" · ")}
                      </p>
                    ) : null}

                    {isPlaylistLobby && canEditModes ? (
                      <fieldset className="flex flex-col gap-2">
                        <legend className="text-[11px] tracking-[0.14em] text-white/55 uppercase">
                          Series modes
                        </legend>
                        {GAME_MODES.map((gameMode) => {
                          const checked = playlistDraft.includes(gameMode.id);
                          return (
                            <label
                              className="flex items-center gap-2 text-sm text-white/85 normal-case"
                              key={gameMode.id}
                            >
                              <input
                                checked={checked}
                                className="accent-[var(--fifa-gold-1)]"
                                disabled={busy || !you}
                                onChange={() =>
                                  setPlaylistDraft((current) =>
                                    togglePlaylistMode(current, gameMode.id)
                                  )
                                }
                                type="checkbox"
                              />
                              {gameMode.name}
                            </label>
                          );
                        })}
                        <FifaButton
                          disabled={busy || !you || playlistDraft.length < 1}
                          onClick={() => void onSavePlaylist()}
                          type="button"
                          variant="ghost"
                        >
                          {busy ? "Saving…" : "Save series modes"}
                        </FifaButton>
                      </fieldset>
                    ) : null}

                    {!isPlaylistLobby && canEditModes ? (
                      <>
                        <label className="text-[11px] tracking-[0.14em] text-white/55 uppercase">
                          Your mode vote
                          <select
                            className="mt-2 w-full border border-white/20 bg-[#141820] px-3 py-2 text-sm tracking-normal text-white normal-case"
                            disabled={busy}
                            onChange={(event) =>
                              setSelectedMode(event.target.value as GameModeId)
                            }
                            value={selectedMode}
                          >
                            {GAME_MODES.map((gameMode) => (
                              <option key={gameMode.id} value={gameMode.id}>
                                {gameMode.name}
                              </option>
                            ))}
                          </select>
                        </label>
                        <FifaButton
                          disabled={busy || !you}
                          onClick={() => void onCastVote()}
                          type="button"
                          variant="ghost"
                        >
                          {voteButtonLabel}
                        </FifaButton>
                      </>
                    ) : null}

                    {seriesComplete ? (
                      <p className="text-xs text-white/55">
                        {isPlaylistLobby
                          ? "Series finished. Pick modes again for another run."
                          : "Series finished. Vote again to play two more modes."}
                      </p>
                    ) : null}

                    {canStartNext ? (
                      <FifaButton
                        disabled={busy}
                        onClick={() => void onStartMatch()}
                        type="button"
                        variant="solid"
                      >
                        {startButtonLabel}
                      </FifaButton>
                    ) : null}

                    {!you?.is_host && nextMode && !needsSuddenDeath ? (
                      <p className="text-xs text-white/45">
                        Waiting for host to start {modeDisplayName(nextMode)}.
                      </p>
                    ) : null}

                    {!you?.is_host && needsSuddenDeath ? (
                      <p className="text-xs text-white/45">
                        Waiting for host to start sudden death.
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {roster.length !== 2 && !activeMatchId ? (
                  <p className="text-xs text-white/45">
                    Need exactly two seats to pick modes and start.
                  </p>
                ) : null}

                <ul className="mt-1 flex flex-col gap-2">
                  {roster.map((player) => {
                    const isYou = Boolean(
                      session?.lobby && player.id === session.lobby.playerId
                    );
                    const vote = modeVotes[player.id];
                    return (
                      <li
                        className="flex items-center justify-between gap-3 border border-white/10 bg-black/25 px-3 py-2"
                        key={player.id}
                      >
                        <span className="font-semibold text-white">
                          {player.display_name}
                          {isYou ? (
                            <span className="ml-2 text-[10px] tracking-[0.16em] text-[var(--fifa-gold-1)] uppercase">
                              You
                            </span>
                          ) : null}
                          {vote ? (
                            <span className="ml-2 text-[10px] tracking-[0.12em] text-white/45 uppercase">
                              {modeDisplayName(vote)}
                            </span>
                          ) : null}
                        </span>
                        {player.is_host ? (
                          <span className="bg-[var(--fifa-gold-1)] px-2 py-0.5 text-[10px] tracking-[0.16em] text-black uppercase">
                            Host
                          </span>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <p className="mt-4 text-sm text-white/45">
                Find a match or invite a friend to see players here.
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

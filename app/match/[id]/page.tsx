"use client";

import type { User } from "@supabase/supabase-js";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { LiveMatchBoard } from "@/app/components/match/LiveMatchBoard";
import { useAuthUser } from "@/app/components/useAuthUser";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { getMatch } from "@/lib/match-api";
import type { MatchPublic } from "@/lib/match-types";
import { ensurePlaySession } from "@/lib/supabase/ensure-play-session";

export default function MatchPage() {
  const params = useParams<{ id: string }>();
  const matchId = typeof params.id === "string" ? params.id : "";
  const { user: authUser, loading: authLoading } = useAuthUser();
  const [bootUser, setBootUser] = useState<User | null>(null);
  const user = authUser ?? bootUser;
  const [match, setMatch] = useState<MatchPublic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authUser) {
      setBootUser(null);
    }
  }, [authUser]);

  useEffect(() => {
    if (authLoading || !matchId) {
      return;
    }
    if (!user) {
      let cancelled = false;
      void ensurePlaySession()
        .then((next) => {
          if (!cancelled) {
            setBootUser(next);
            setError(null);
          }
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setLoading(false);
            setError(
              err instanceof Error ? err.message : "Could not join as guest."
            );
          }
        });
      return () => {
        cancelled = true;
      };
    }

    let cancelled = false;
    setLoading(true);
    void getMatch(matchId)
      .then((next) => {
        if (!cancelled) {
          setMatch(next);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Failed to load match."
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [authLoading, matchId, user]);

  return (
    <FifaShell active="play">
      <div className="mb-5 flex flex-wrap items-center gap-3 pt-2 text-[11px] tracking-[0.16em] uppercase">
        <Link
          className="text-white/50 hover:text-[var(--fifa-gold-1)]"
          href="/dashboard"
        >
          Play
        </Link>
        <span className="text-white/25">/</span>
        <span className="text-[var(--fifa-gold-1)]">Match</span>
      </div>

      {loading || authLoading ? (
        <p className="text-sm tracking-[0.14em] text-[var(--fifa-sub)] uppercase">
          Loading match…
        </p>
      ) : null}

      {error ? (
        <div className="py-10">
          <p className="text-sm" style={{ color: FIFA_COLORS.danger }}>
            {error}
          </p>
          {user ? null : (
            <Link
              className="mt-4 inline-flex text-sm tracking-[0.14em] text-[var(--fifa-gold-1)] uppercase hover:underline"
              href={`/login?next=${encodeURIComponent(`/match/${matchId}`)}`}
            >
              Sign in
            </Link>
          )}
        </div>
      ) : null}

      {match ? <LiveMatchBoard initialMatch={match} /> : null}
    </FifaShell>
  );
}

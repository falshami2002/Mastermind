"use client";

import HCaptcha from "@hcaptcha/react-hcaptcha";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { LiveMatchBoard } from "@/app/components/match/LiveMatchBoard";
import { useAuthUser } from "@/app/components/useAuthUser";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { getMatch } from "@/lib/match-api";
import type { MatchPublic } from "@/lib/match-types";
import { ensurePlaySession } from "@/lib/supabase/ensure-play-session";
import {
  getHcaptchaSiteKey,
  isCaptchaRequiredError,
  resetHcaptcha,
} from "@/lib/supabase/hcaptcha";

export default function MatchPage() {
  const params = useParams<{ id: string }>();
  const matchId = typeof params.id === "string" ? params.id : "";
  const { user, loading: authLoading } = useAuthUser();
  const [match, setMatch] = useState<MatchPublic | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [awaitingCaptcha, setAwaitingCaptcha] = useState(false);
  const [captchaBusy, setCaptchaBusy] = useState(false);
  // Same pattern as https://supabase.com/docs/guides/auth/auth-captcha
  const [captchaToken, setCaptchaToken] = useState<string>();
  const captcha = useRef<HCaptcha>(null);
  const hcaptchaSiteKey = getHcaptchaSiteKey();

  useEffect(() => {
    if (authLoading || !matchId) {
      return;
    }
    if (!user) {
      let cancelled = false;
      void ensurePlaySession()
        .then(() => {
          if (!cancelled) {
            setAwaitingCaptcha(false);
            setCaptchaToken(undefined);
            setError(null);
          }
        })
        .catch((err: unknown) => {
          if (cancelled) {
            return;
          }
          if (isCaptchaRequiredError(err)) {
            setAwaitingCaptcha(true);
            setLoading(false);
            setError(null);
            return;
          }
          setLoading(false);
          setError(
            err instanceof Error ? err.message : "Could not join as guest."
          );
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

  useEffect(() => {
    if (!(awaitingCaptcha && captchaToken)) {
      return;
    }
    // Consume the token immediately so a cancelled effect cannot reuse it.
    const token = captchaToken;
    setCaptchaToken(undefined);
    let cancelled = false;
    setCaptchaBusy(true);
    setError(null);
    void ensurePlaySession(token)
      .then(() => {
        if (cancelled) {
          return;
        }
        resetHcaptcha(captcha.current);
        setAwaitingCaptcha(false);
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        resetHcaptcha(captcha.current);
        setError(
          err instanceof Error ? err.message : "Could not join as guest."
        );
        setAwaitingCaptcha(true);
      })
      .finally(() => {
        if (!cancelled) {
          setCaptchaBusy(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [awaitingCaptcha, captchaToken]);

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

      {awaitingCaptcha && !user ? (
        <div className="flex flex-col gap-3 py-6">
          <p className="text-sm text-[var(--fifa-sub)]">
            {captchaBusy
              ? "Starting guest session…"
              : "Complete the check to view this match."}
          </p>
          <div className="flex justify-center">
            <HCaptcha
              onExpire={() => {
                setCaptchaToken(undefined);
              }}
              onVerify={(token) => {
                setCaptchaToken(token);
              }}
              ref={captcha}
              sitekey={hcaptchaSiteKey}
            />
          </div>
        </div>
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

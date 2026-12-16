"use client";

import HCaptcha from "@hcaptcha/react-hcaptcha";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import { Suspense, useEffect, useRef, useState } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { seedDisplayNameIfEmpty } from "@/lib/player-session-seed";
import { isSafeRelativePath } from "@/lib/safe-path";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { displayNameFromUser } from "@/lib/supabase/display-name";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";
import {
  getHcaptchaSiteKey,
  isHcaptchaConfigured,
  resetHcaptcha,
} from "@/lib/supabase/hcaptcha";

export default function LogInPage() {
  return (
    <Suspense
      fallback={
        <FifaShell active="login">
          <div className="py-16 text-center text-sm tracking-[0.16em] text-[var(--fifa-sub)] uppercase">
            Loading…
          </div>
        </FifaShell>
      }
    >
      <LogInForm />
    </Suspense>
  );
}

function LogInForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  // Same pattern as https://supabase.com/docs/guides/auth/auth-captcha
  const [captchaToken, setCaptchaToken] = useState<string>();
  const captcha = useRef<HCaptcha>(null);
  const needsCaptcha = isHcaptchaConfigured();
  const hcaptchaSiteKey = getHcaptchaSiteKey();

  const nextRaw = searchParams.get("next") ?? "/dashboard";
  const next = isSafeRelativePath(nextRaw) ? nextRaw : "/dashboard";

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      return;
    }
    const supabase = createBrowserSupabaseClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setRecoveryMode(true);
        setInfo("Choose a new password to finish resetting your account.");
        setError(null);
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);

    if (!isSupabaseConfigured()) {
      setError(supabaseConfigErrorMessage());
      return;
    }

    if (needsCaptcha && !recoveryMode && !captchaToken) {
      setError("Complete the captcha to sign in.");
      return;
    }

    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();

      if (recoveryMode) {
        if (newPassword.length < 6) {
          throw new Error("Password must be at least 6 characters.");
        }
        if (newPassword !== confirmPassword) {
          throw new Error("Passwords do not match.");
        }
        const { error: updateError } = await supabase.auth.updateUser({
          password: newPassword,
        });
        if (updateError) {
          throw updateError;
        }
        setRecoveryMode(false);
        setNewPassword("");
        setConfirmPassword("");
        setInfo("Password updated. You are signed in.");
        router.refresh();
        router.push(next);
        return;
      }

      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
          options: { captchaToken },
        });
      resetHcaptcha(captcha.current);
      setCaptchaToken(undefined);
      if (signInError) {
        throw signInError;
      }

      seedDisplayNameIfEmpty(displayNameFromUser(data.user));

      router.refresh();
      router.push(next);
    } catch (err) {
      resetHcaptcha(captcha.current);
      setCaptchaToken(undefined);
      setError(err instanceof Error ? err.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  async function onForgotPassword() {
    setError(null);
    setInfo(null);
    if (!email.trim()) {
      setError("Enter your email first, then request a reset.");
      return;
    }
    if (!isSupabaseConfigured()) {
      setError(supabaseConfigErrorMessage());
      return;
    }
    if (needsCaptcha && !captchaToken) {
      setError("Complete the captcha, then request a reset.");
      return;
    }

    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const redirectTo = `${window.location.origin}/login`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        {
          redirectTo,
          captchaToken,
        }
      );
      resetHcaptcha(captcha.current);
      setCaptchaToken(undefined);
      if (resetError) {
        throw resetError;
      }
      setInfo("Check your email for a password reset link.");
    } catch (err) {
      resetHcaptcha(captcha.current);
      setCaptchaToken(undefined);
      setError(
        err instanceof Error ? err.message : "Could not send reset email."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <FifaShell active="login">
      <div className="flex justify-center py-2">
        <Panel className="w-full max-w-md" hoverLift={false}>
          <form className="flex flex-col gap-5 p-7 md:p-8" onSubmit={onSubmit}>
            <div>
              <p className="text-[11px] tracking-[0.2em] text-[var(--fifa-gold-1)] uppercase">
                Account
              </p>
              <h1 className="fifa-display mt-1 text-4xl text-white">
                {recoveryMode ? "NEW PASSWORD" : "SIGN IN"}
              </h1>
              <p className="mt-2 text-sm text-[var(--fifa-sub)]">
                {recoveryMode
                  ? "Choose a new password to finish resetting."
                  : "Welcome back."}
              </p>
            </div>

            {recoveryMode ? (
              <>
                <FifaField
                  autoComplete="new-password"
                  label="New password"
                  name="newPassword"
                  onChange={(event) => setNewPassword(event.target.value)}
                  placeholder="••••••••"
                  required
                  type="password"
                  value={newPassword}
                />
                <FifaField
                  autoComplete="new-password"
                  label="Confirm password"
                  name="confirmPassword"
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  placeholder="••••••••"
                  required
                  type="password"
                  value={confirmPassword}
                />
              </>
            ) : (
              <>
                <FifaField
                  autoComplete="email"
                  label="Email"
                  name="email"
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@club.com"
                  required
                  type="email"
                  value={email}
                />
                <FifaField
                  autoComplete="current-password"
                  label="Password"
                  name="password"
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  required
                  type="password"
                  value={password}
                />

                <div className="flex items-center justify-between gap-3 text-sm">
                  <button
                    className="text-[var(--fifa-sub)] hover:text-[var(--fifa-gold-1)] disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void onForgotPassword()}
                    type="button"
                  >
                    Forgot password?
                  </button>
                  <Link
                    className="text-[var(--fifa-gold-1)] hover:text-white"
                    href={`/signup?next=${encodeURIComponent(next)}`}
                  >
                    Create account
                  </Link>
                </div>
              </>
            )}

            {needsCaptcha && !recoveryMode ? (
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
            ) : null}

            {error ? (
              <p className="text-sm" style={{ color: FIFA_COLORS.danger }}>
                {error}
              </p>
            ) : null}
            {info ? (
              <p className="text-sm" style={{ color: FIFA_COLORS.success }}>
                {info}
              </p>
            ) : null}

            <FifaButton
              className="w-full"
              disabled={
                busy ||
                (recoveryMode
                  ? newPassword.length < 6 || confirmPassword.length < 6
                  : email.trim().length < 3 ||
                    password.length < 6 ||
                    (needsCaptcha && !captchaToken))
              }
              type="submit"
              variant="solid"
            >
              {(() => {
                if (busy) {
                  return "Working…";
                }
                if (recoveryMode) {
                  return "Update password";
                }
                return "Login";
              })()}
            </FifaButton>
          </form>
        </Panel>
      </div>
    </FifaShell>
  );
}

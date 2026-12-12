"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import { Suspense, useState } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";
import { displayNameFromUser } from "@/app/components/useAuthUser";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { updatePlayerSession } from "@/lib/player-session";
import { isSafeRelativePath } from "@/lib/safe-path";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const nextRaw = searchParams.get("next") ?? "/dashboard";
  const next = isSafeRelativePath(nextRaw) ? nextRaw : "/dashboard";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);

    if (!isSupabaseConfigured()) {
      setError(supabaseConfigErrorMessage());
      return;
    }

    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error: signInError } =
        await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
      if (signInError) {
        throw signInError;
      }

      const name = displayNameFromUser(data.user);
      if (name) {
        updatePlayerSession({ displayName: name });
      }

      router.refresh();
      router.push(next);
    } catch (err) {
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
    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const redirectTo = `${window.location.origin}/login`;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email.trim(),
        { redirectTo }
      );
      if (resetError) {
        throw resetError;
      }
      setInfo("Check your email for a password reset link.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not send reset email."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <FifaShell active="login">
      <div className="flex min-h-[70vh] items-center justify-center py-8">
        <Panel className="w-full max-w-md" hoverLift={false}>
          <form className="flex flex-col gap-5 p-7 md:p-8" onSubmit={onSubmit}>
            <div>
              <p className="text-[11px] tracking-[0.2em] text-[var(--fifa-gold-1)] uppercase">
                Account
              </p>
              <h1 className="fifa-display mt-1 text-4xl text-white">SIGN IN</h1>
              <p className="mt-2 text-sm text-[var(--fifa-sub)]">
                Sign in with your Supabase Auth email and password.
              </p>
            </div>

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
                href="/signup"
              >
                Create account
              </Link>
            </div>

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
              disabled={busy || email.trim().length < 3 || password.length < 6}
              type="submit"
              variant="solid"
            >
              {busy ? "Working…" : "Login"}
            </FifaButton>
          </form>
        </Panel>
      </div>
    </FifaShell>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { useState } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";
import { FIFA_COLORS } from "@/app/theme/fifa";
import { normalizeSessionDisplayName } from "@/lib/player-session";
import { seedDisplayNameIfEmpty } from "@/lib/player-session-seed";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  isSupabaseConfigured,
  supabaseConfigErrorMessage,
} from "@/lib/supabase/env";

export default function SignUpPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setInfo(null);

    const displayName = normalizeSessionDisplayName(username);
    if (displayName.length < 2) {
      setError("Username must be at least 2 characters.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    if (!isSupabaseConfigured()) {
      setError(supabaseConfigErrorMessage());
      return;
    }

    setBusy(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            display_name: displayName,
            username: displayName,
          },
        },
      });
      if (signUpError) {
        throw signUpError;
      }

      seedDisplayNameIfEmpty(displayName);

      if (data.session) {
        router.refresh();
        router.push("/dashboard");
        return;
      }

      // Email confirmation may be required depending on project settings.
      setInfo("Account created. Check your email to confirm, then sign in.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign up.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <FifaShell active="signup">
      <div className="flex min-h-[70vh] items-center justify-center py-8">
        <Panel className="w-full max-w-md" hoverLift={false}>
          <form className="flex flex-col gap-5 p-7 md:p-8" onSubmit={onSubmit}>
            <div>
              <p className="text-[11px] tracking-[0.2em] text-[var(--fifa-gold-1)] uppercase">
                Account
              </p>
              <h1 className="fifa-display mt-1 text-4xl text-white">
                CREATE PROFILE
              </h1>
              <p className="mt-2 text-sm text-[var(--fifa-sub)]">
                Creates a Supabase Auth user. Your username seeds the lobby
                display name.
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
              autoComplete="nickname"
              label="Username"
              maxLength={24}
              name="username"
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Display name"
              required
              type="text"
              value={username}
            />
            <FifaField
              autoComplete="new-password"
              label="Password"
              name="password"
              onChange={(event) => setPassword(event.target.value)}
              placeholder="••••••••"
              required
              type="password"
              value={password}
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

            <div className="text-sm text-[var(--fifa-sub)]">
              Already registered?{" "}
              <Link
                className="text-[var(--fifa-gold-1)] hover:text-white"
                href="/login"
              >
                Sign in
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
              disabled={busy}
              type="submit"
              variant="solid"
            >
              {busy ? "Working…" : "Sign up"}
            </FifaButton>
          </form>
        </Panel>
      </div>
    </FifaShell>
  );
}

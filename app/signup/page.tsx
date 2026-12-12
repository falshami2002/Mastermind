"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";

export default function SignUpPage() {
  function onSubmit(event: FormEvent) {
    event.preventDefault();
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
                Placeholder signup — visual system only until Supabase Auth is
                connected.
              </p>
            </div>

            <FifaField
              label="Email"
              name="email"
              placeholder="you@club.com"
              type="email"
            />
            <FifaField
              label="Username"
              name="username"
              placeholder="Display name"
              type="text"
            />
            <FifaField
              label="Password"
              name="password"
              placeholder="••••••••"
              type="password"
            />
            <FifaField
              label="Confirm password"
              name="confirmPassword"
              placeholder="••••••••"
              type="password"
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

            <FifaButton className="w-full" type="submit" variant="solid">
              Sign up
            </FifaButton>
          </form>
        </Panel>
      </div>
    </FifaShell>
  );
}

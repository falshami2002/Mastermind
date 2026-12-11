"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";

export default function SignUpPage() {
  function onSubmit(event: FormEvent) {
    event.preventDefault();
  }

  return (
    <FifaShell active="signup">
      <div className="min-h-[70vh] flex items-center justify-center py-8">
        <Panel className="w-full max-w-md" hoverLift={false}>
          <form className="p-7 md:p-8 flex flex-col gap-5" onSubmit={onSubmit}>
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--fifa-gold-1)]">
                Account
              </p>
              <h1 className="fifa-display text-4xl text-white mt-1">CREATE PROFILE</h1>
              <p className="mt-2 text-sm text-[var(--fifa-sub)]">
                Placeholder signup — visual system only until Supabase Auth is connected.
              </p>
            </div>

            <FifaField label="Email" type="email" name="email" placeholder="you@club.com" />
            <FifaField label="Username" type="text" name="username" placeholder="Display name" />
            <FifaField label="Password" type="password" name="password" placeholder="••••••••" />
            <FifaField
              label="Confirm password"
              type="password"
              name="confirmPassword"
              placeholder="••••••••"
            />

            <div className="text-sm text-[var(--fifa-sub)]">
              Already registered?{" "}
              <Link href="/login" className="text-[var(--fifa-gold-1)] hover:text-white">
                Sign in
              </Link>
            </div>

            <FifaButton type="submit" variant="solid" className="w-full">
              Sign up
            </FifaButton>
          </form>
        </Panel>
      </div>
    </FifaShell>
  );
}

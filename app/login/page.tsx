"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";

export default function LogInPage() {
  function onSubmit(event: FormEvent) {
    event.preventDefault();
  }

  return (
    <FifaShell active="login">
      <div className="min-h-[70vh] flex items-center justify-center py-8">
        <Panel className="w-full max-w-md" hoverLift={false}>
          <form className="p-7 md:p-8 flex flex-col gap-5" onSubmit={onSubmit}>
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-[var(--fifa-gold-1)]">
                Account
              </p>
              <h1 className="fifa-display text-4xl text-white mt-1">SIGN IN</h1>
              <p className="mt-2 text-sm text-[var(--fifa-sub)]">
                Auth wiring comes next. This screen matches the play menus for now.
              </p>
            </div>

            <FifaField label="Email" type="email" name="email" placeholder="you@club.com" />
            <FifaField label="Password" type="password" name="password" placeholder="••••••••" />

            <div className="flex items-center justify-between gap-3 text-sm">
              <button
                type="button"
                className="text-[var(--fifa-sub)] hover:text-[var(--fifa-gold-1)]"
              >
                Forgot password?
              </button>
              <Link href="/signup" className="text-[var(--fifa-gold-1)] hover:text-white">
                Create account
              </Link>
            </div>

            <FifaButton type="submit" variant="solid" className="w-full">
              Login
            </FifaButton>
          </form>
        </Panel>
      </div>
    </FifaShell>
  );
}

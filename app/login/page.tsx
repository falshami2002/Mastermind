"use client";

import Link from "next/link";
import type { FormEvent } from "react";
import { FifaButton } from "@/app/components/fifa/FifaButton";
import { FifaField } from "@/app/components/fifa/FifaField";
import { FifaShell } from "@/app/components/fifa/FifaShell";
import { Panel } from "@/app/components/fifa/Panel";

export default function LogInPage() {
  function onSubmit(event: FormEvent) {
    event.preventDefault();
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
                Auth wiring comes next. This screen matches the play menus for
                now.
              </p>
            </div>

            <FifaField
              label="Email"
              name="email"
              placeholder="you@club.com"
              type="email"
            />
            <FifaField
              label="Password"
              name="password"
              placeholder="••••••••"
              type="password"
            />

            <div className="flex items-center justify-between gap-3 text-sm">
              <button
                className="text-[var(--fifa-sub)] hover:text-[var(--fifa-gold-1)]"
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

            <FifaButton className="w-full" type="submit" variant="solid">
              Login
            </FifaButton>
          </form>
        </Panel>
      </div>
    </FifaShell>
  );
}

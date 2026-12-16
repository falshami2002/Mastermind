"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuthUser } from "@/app/components/useAuthUser";
import type { FifaNavId } from "@/app/theme/fifa";
import { FIFA_COLORS, FIFA_NAV } from "@/app/theme/fifa";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export type DockedNavProps = {
  active?: FifaNavId;
};

function NavLink({
  href,
  label,
  isActive,
  className = "",
}: {
  href: string;
  label: string;
  isActive: boolean;
  className?: string;
}) {
  return (
    <Link
      className={`group relative shrink-0 pb-1 text-[13px] font-semibold tracking-[0.14em] uppercase transition-colors ${
        isActive
          ? "text-[var(--fifa-gold-1)]"
          : "text-white/80 hover:text-[var(--fifa-gold-1)]"
      } ${className}`}
      href={href}
    >
      {label}
      <span
        className={`absolute -top-[13px] right-0 left-0 h-px transition-opacity ${
          isActive ? "opacity-100" : "opacity-0 group-hover:opacity-100"
        }`}
        style={{
          background: isActive
            ? `linear-gradient(90deg, rgba(246,201,69,0) 0%, rgba(246,201,69,0.7) 20%, ${FIFA_COLORS.gold1} 40%, ${FIFA_COLORS.gold2} 60%, rgba(246,201,69,0.7) 80%, rgba(246,201,69,0) 100%)`
            : `linear-gradient(90deg, transparent, ${FIFA_COLORS.gold1}, transparent)`,
          boxShadow: isActive
            ? "0 0 6px rgba(246,201,69,0.55), 0 0 12px rgba(255,159,26,0.35)"
            : "none",
        }}
      />
    </Link>
  );
}

export function DockedNav({ active = "home" }: DockedNavProps) {
  const router = useRouter();
  const { user, loading, displayName, hasAccount, isAnonymous } = useAuthUser();
  const [signingOut, setSigningOut] = useState(false);

  const primaryTabs = FIFA_NAV.filter(
    (tab) =>
      tab.id === "home" ||
      tab.id === "play" ||
      tab.id === "modes" ||
      tab.id === "profile"
  );
  const guestTabs = FIFA_NAV.filter(
    (tab) => tab.id === "login" || tab.id === "signup"
  );
  const showAccountLinks = !(loading || hasAccount);

  async function onSignOut() {
    if (!isSupabaseConfigured() || signingOut) {
      return;
    }
    setSigningOut(true);
    try {
      await createBrowserSupabaseClient().auth.signOut();
      router.refresh();
      router.push("/");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <div className="w-full">
      <div className="mx-auto w-full max-w-[1280px] px-6">
        <nav
          aria-label="Primary"
          className="relative flex h-12 items-center gap-6 overflow-x-auto px-2 select-none md:gap-8 md:px-6"
        >
          <div className="absolute inset-x-0 top-0 h-px bg-white/25" />

          {primaryTabs.map((tab) => (
            <NavLink
              href={tab.href}
              isActive={tab.id === active}
              key={tab.id}
              label={tab.label}
            />
          ))}

          <div className="ml-auto flex shrink-0 items-center gap-6 md:gap-8">
            {!loading && hasAccount ? (
              <>
                <span className="max-w-[10rem] truncate text-[11px] tracking-[0.12em] text-white/55 uppercase md:max-w-[14rem]">
                  {displayName || user?.email}
                </span>
                <button
                  className="pb-1 text-[13px] font-semibold tracking-[0.14em] text-white/80 uppercase transition-colors hover:text-[var(--fifa-gold-1)] disabled:opacity-50"
                  disabled={signingOut}
                  onClick={() => void onSignOut()}
                  type="button"
                >
                  {signingOut ? "…" : "Sign out"}
                </button>
              </>
            ) : null}

            {!loading && isAnonymous ? (
              <span className="hidden text-[11px] tracking-[0.12em] text-white/45 uppercase sm:inline">
                Guest
              </span>
            ) : null}

            {showAccountLinks
              ? guestTabs.map((tab) => (
                  <NavLink
                    href={tab.href}
                    isActive={tab.id === active}
                    key={tab.id}
                    label={tab.label}
                  />
                ))
              : null}
          </div>
        </nav>
      </div>
    </div>
  );
}

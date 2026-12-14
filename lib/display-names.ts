import { normalizeDisplayName } from "@/lib/lobbies";

const GUEST_RE = /^Guest\d{4}$/u;

/** Random Guest#### for players who have not chosen a name. */
export function generateGuestDisplayName(
  random: () => number = Math.random
): string {
  const n = 1000 + Math.floor(random() * 9000);
  return `Guest${n}`;
}

export function isGuestDisplayName(name: string): boolean {
  return GUEST_RE.test(name.trim());
}

/** Normalize a chosen name, or assign Guest#### when blank. */
export function ensureDisplayName(name: string): string {
  const normalized = normalizeDisplayName(name);
  if (normalized.length >= 2) {
    return normalized;
  }
  return generateGuestDisplayName();
}

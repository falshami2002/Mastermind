import {
  loadPlayerSession,
  normalizeSessionDisplayName,
  updatePlayerSession,
} from "@/lib/player-session";

/** Fill an empty local display name from Auth — never overwrite a custom one. */
export function seedDisplayNameIfEmpty(name: string): void {
  const normalized = normalizeSessionDisplayName(name);
  if (normalized.length < 2) {
    return;
  }
  const current = loadPlayerSession();
  if (current.displayName.trim().length >= 2) {
    return;
  }
  updatePlayerSession({ displayName: normalized });
}

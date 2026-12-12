import { normalizeLobbyCode } from "@/lib/lobbies";

const TRAILING_SLASH_RE = /\/$/u;

/** Build a join deep-link for a lobby code. */
export function buildLobbySharePath(code: string): string {
  const normalized = normalizeLobbyCode(code);
  const params = new URLSearchParams({
    mode: "join",
    code: normalized,
  });
  return `/dashboard?${params.toString()}`;
}

export function buildLobbyShareUrl(code: string, origin: string): string {
  const base = origin.replace(TRAILING_SLASH_RE, "");
  return `${base}${buildLobbySharePath(code)}`;
}

export async function copyText(value: string): Promise<boolean> {
  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    await navigator.clipboard.writeText(value);
    return true;
  }

  if (typeof document === "undefined") {
    return false;
  }

  const textarea = document.createElement("textarea");
  textarea.value = value;
  textarea.setAttribute("readonly", "");
  textarea.style.position = "fixed";
  textarea.style.left = "-9999px";
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(textarea);
  return ok;
}

import { AsyncLocalStorage } from "node:async_hooks";

const requestOrigin = new AsyncLocalStorage<string>();

/** Remember the public origin of the current match request. */
export function runWithRequestOrigin<T>(
  origin: string,
  run: () => Promise<T>
): Promise<T> {
  return requestOrigin.run(origin, run);
}

export function currentRequestOrigin(): string | undefined {
  return requestOrigin.getStore();
}

/** Public origin for this request, including deploy previews. */
export function requestSiteOrigin(request: Request): string | null {
  try {
    const { origin } = new URL(request.url);
    if (
      origin.startsWith("https://") ||
      origin.startsWith("http://localhost") ||
      origin.startsWith("http://127.0.0.1")
    ) {
      return origin;
    }
  } catch {
    return null;
  }
  return null;
}

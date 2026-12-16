type Listener = () => void;

const listeners = new Set<Listener>();

/**
 * Subscribe to local auth sync pings (e.g. after ensurePlaySession finds a
 * session without an Auth event). Returns an unsubscribe function.
 */
export function onAuthLocalSync(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Ask browser auth hooks to re-read getSession(). */
export function notifyAuthLocalSync(): void {
  for (const listener of listeners) {
    listener();
  }
}

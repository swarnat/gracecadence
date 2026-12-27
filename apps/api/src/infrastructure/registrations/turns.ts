/**
 * Runs work with the same key one after another within this process. Work that
 * waits starts its transaction only when it is its turn, so many submissions
 * at once do not use up the retries for serialization failures. Those retries
 * still protect against a second process.
 */
export function createTurns() {
  const last = new Map<string, Promise<unknown>>();
  return async function inTurn<T>(key: string, work: () => Promise<T>) {
    const current = (last.get(key) ?? Promise.resolve()).then(work);
    const settled = current.catch(() => undefined);
    last.set(key, settled);
    try {
      return await current;
    } finally {
      if (last.get(key) === settled) last.delete(key);
    }
  };
}

/** The turns of offers, shared by everybody who changes registrations. */
export const inOfferTurn = createTurns();

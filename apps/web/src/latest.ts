import { getCurrentScope, onScopeDispose } from "vue";

/**
 * Runs a request so that only the newest call wins. Starting a new call
 * aborts the previous request through its AbortSignal; a superseded call
 * resolves to undefined instead of returning a stale result or error.
 */
export function useLatest<T, A extends unknown[] = []>(
  fetcher: (signal: AbortSignal, ...args: A) => Promise<T>,
) {
  let controller: AbortController | undefined;
  async function run(...args: A): Promise<T | undefined> {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    try {
      const value = await fetcher(current.signal, ...args);
      return current.signal.aborted ? undefined : value;
    } catch (error) {
      if (current.signal.aborted) return undefined;
      throw error;
    }
  }
  function abort() {
    controller?.abort();
    controller = undefined;
  }
  if (getCurrentScope()) onScopeDispose(abort);
  return { run, abort };
}

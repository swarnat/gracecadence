import { describe, expect, it } from "vitest";
import { effectScope } from "vue";
import { useLatest } from "./latest";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

describe("useLatest", () => {
  it("returns the result of the newest call and drops older ones", async () => {
    const calls: {
      signal: AbortSignal;
      answer: ReturnType<typeof deferred<string>>;
    }[] = [];
    const latest = useLatest((signal) => {
      const answer = deferred<string>();
      calls.push({ signal, answer });
      return answer.promise;
    });
    const first = latest.run();
    const second = latest.run();
    expect(calls[0]?.signal.aborted).toBe(true);
    expect(calls[1]?.signal.aborted).toBe(false);
    calls[1]?.answer.resolve("new");
    calls[0]?.answer.resolve("old");
    await expect(second).resolves.toBe("new");
    await expect(first).resolves.toBeUndefined();
  });

  it("passes arguments to the fetcher", async () => {
    const latest = useLatest((_signal, id: string, page: number) =>
      Promise.resolve(id + page),
    );
    await expect(latest.run("a", 2)).resolves.toBe("a2");
  });

  it("rethrows errors of the current call only", async () => {
    const answers: ReturnType<typeof deferred<string>>[] = [];
    const latest = useLatest(() => {
      const answer = deferred<string>();
      answers.push(answer);
      return answer.promise;
    });
    const stale = latest.run();
    const current = latest.run();
    answers[0]?.reject(new Error("aborted"));
    answers[1]?.reject(new Error("failed"));
    await expect(stale).resolves.toBeUndefined();
    await expect(current).rejects.toThrow("failed");
  });

  it("aborts the running request when its scope ends", () => {
    const scope = effectScope();
    let signal: AbortSignal | undefined;
    scope.run(() => {
      void useLatest((current) => {
        signal = current;
        return new Promise(() => undefined);
      }).run();
    });
    expect(signal?.aborted).toBe(false);
    scope.stop();
    expect(signal?.aborted).toBe(true);
  });

  it("aborts on request", async () => {
    let signal: AbortSignal | undefined;
    const latest = useLatest((current) => {
      signal = current;
      return Promise.resolve(1);
    });
    const running = latest.run();
    latest.abort();
    expect(signal?.aborted).toBe(true);
    await expect(running).resolves.toBeUndefined();
  });
});

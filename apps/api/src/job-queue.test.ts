import type { PgBoss } from "pg-boss";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database";
import { JobQueue, queueNames } from "./job-queue";

type Handler = (
  jobs: { id: string; data: { n: number } }[],
) => Promise<{ id: string; status: string }[]>;

function fakeBoss() {
  const handlers = new Map<string, Handler>();
  const boss = {
    on: vi.fn(),
    start: vi.fn().mockResolvedValue(undefined),
    createQueue: vi.fn().mockResolvedValue(undefined),
    updateQueue: vi.fn().mockResolvedValue(undefined),
    schedule: vi.fn().mockResolvedValue(undefined),
    work: vi.fn((name: string, options: object, handler: Handler) => {
      handlers.set(name, handler);
      return Promise.resolve(name);
    }),
  };
  return { boss, handlers };
}

// The tests never send jobs in a transaction.
const noDatabase = undefined as unknown as Database;

describe("JobQueue", () => {
  it("settles each job of a batch on its own", async () => {
    const { boss, handlers } = fakeBoss();
    const queue = new JobQueue(
      () => "postgres://test",
      noDatabase,
      () => boss as unknown as PgBoss,
    );
    await queue.start();
    const seen: number[] = [];
    await queue.workEach<{ n: number }>(queueNames.mail, ({ data }) => {
      seen.push(data.n);
      return data.n === 2
        ? Promise.reject(new Error("SMTP"))
        : Promise.resolve();
    });
    expect(boss.work).toHaveBeenCalledWith(
      queueNames.mail,
      expect.objectContaining({ batchSize: 10, perJobResults: true }),
      expect.any(Function),
    );
    const handler = handlers.get(queueNames.mail);
    const results = await handler?.(
      [1, 2, 3].map((n) => ({ id: "job-" + n, data: { n } })),
    );
    expect(seen).toEqual([1, 2, 3]);
    expect(results).toEqual([
      { id: "job-1", status: "completed" },
      { id: "job-2", status: "failed" },
      { id: "job-3", status: "completed" },
    ]);
  });

  it("runs a daily job at its time in the parish time zone", async () => {
    const { boss, handlers } = fakeBoss();
    const queue = new JobQueue(
      () => "postgres://test",
      noDatabase,
      () => boss as unknown as PgBoss,
    );
    await queue.start();
    const work = vi.fn().mockResolvedValue(undefined);
    const name = queueNames.announcementCleanup;
    await queue.scheduled(name, work);
    expect(boss.schedule).toHaveBeenCalledWith(name, "1 0 * * *", undefined, {
      tz: "Europe/Berlin",
    });
    await handlers.get(name)?.([{ id: "job", data: { n: 1 } }]);
    expect(work).toHaveBeenCalledOnce();
  });

  it("logs the error object of the queue", async () => {
    const { boss } = fakeBoss();
    const queue = new JobQueue(
      () => "postgres://test",
      noDatabase,
      () => boss as unknown as PgBoss,
    );
    await queue.start();
    expect(boss.on).toHaveBeenCalledWith("error", expect.any(Function));
  });
});

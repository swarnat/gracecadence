import { PgBoss } from "pg-boss";
import { expect } from "vitest";
import { requireFixture } from "../../../../tests/fixture";

/** Triggers a daily job of the API once per run and waits until it is done. */
export async function runDailyJob(databaseUrl: string, queue: string) {
  const boss = new PgBoss(databaseUrl);
  await boss.start();
  try {
    const id = requireFixture(await boss.send(queue));
    await expect
      .poll(async () => (await boss.findJobs(queue, { id }))[0]?.state, {
        timeout: 15000,
      })
      .toBe("completed");
  } finally {
    await boss.stop();
  }
}

import { describe, expect, it } from "vitest";
import { deleteExpiredAnswers } from "./delete-expired-answers.js";

describe("deleting expired answers", () => {
  const run = async (today: string, days: number) => {
    const offers = { early: "2027-07-16", late: "2027-07-17" };
    const deleted: string[] = [];
    await deleteExpiredAnswers({
      today: () => today,
      retentionDays: () => Promise.resolve(days),
      findEndedBefore: (day) =>
        Promise.resolve(
          Object.entries(offers).flatMap(([id, endsOn]) =>
            endsOn < day ? [id] : [],
          ),
        ),
      deleteAnswers: (id, endedBefore) => {
        if (offers[id as keyof typeof offers] < endedBefore) deleted.push(id);
        return Promise.resolve();
      },
    });
    return deleted;
  };

  it("keeps the answers for all days of the period", async () => {
    expect(await run("2027-08-15", 30)).toEqual([]);
    expect(await run("2027-08-16", 30)).toEqual(["early"]);
    expect(await run("2027-08-17", 30)).toEqual(["early", "late"]);
    expect(await run("2027-07-18", 1)).toEqual(["early"]);
  });

  it("passes the period on, so that an extended offer keeps its answers", async () => {
    const deletions: string[][] = [];
    await deleteExpiredAnswers({
      today: () => "2027-08-17",
      retentionDays: () => Promise.resolve(30),
      findEndedBefore: () => Promise.resolve(["offer"]),
      deleteAnswers: (...deletion) => {
        deletions.push(deletion);
        return Promise.resolve();
      },
    });
    expect(deletions).toEqual([["offer", "2027-07-18"]]);
  });
});

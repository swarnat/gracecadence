import { expect, it } from "vitest";
import { countUnreadNotifications } from "./notifications.js";

/** Counts with the newest first; only the last ones are still visible. */
function count({ hidden, visible }: { hidden: number; visible: number }) {
  const all = Array.from({ length: hidden + visible }, (_, index) => ({
    id: String(index),
    category: "POST" as const,
    subjectId: String(index),
    createdAt: new Date(0),
    readAt: null,
  }));
  return countUnreadNotifications(
    { personId: "p", simulation: false },
    {
      now: () => new Date(0),
      list: (_, { offset, limit }) =>
        Promise.resolve(all.slice(offset, offset + limit)),
      describe: (_, __, ids) =>
        Promise.resolve(
          ids
            .filter((id) => Number(id) >= hidden)
            .map((id) => ({ id, title: "T", detail: "D", path: "/" })),
        ),
    },
  );
}

it("counts older notifications behind those that are no longer visible", async () => {
  expect(await count({ hidden: 150, visible: 3 })).toBe(3);
  expect(await count({ hidden: 99, visible: 0 })).toBe(0);
});

it("stops counting at 99", async () => {
  expect(await count({ hidden: 50, visible: 300 })).toBe(99);
});

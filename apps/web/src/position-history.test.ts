import { describe, expect, it } from "vitest";
import { positionHistory } from "./position-history";

describe("position history", () => {
  it("orders requests, commitments and the swap together chronologically", () => {
    const history = positionHistory({
      attempts: [
        {
          id: "original",
          requestedAt: "2026-03-01T10:00:00Z",
          answeredAt: "2026-03-02T10:00:00Z",
          state: "ACCEPTED",
          person: { firstName: "Anna", lastName: "Alt" },
        },
        {
          id: "replacement",
          requestedAt: "2026-03-04T10:00:00Z",
          answeredAt: "2026-03-04T10:00:00Z",
          state: "ACCEPTED",
          person: { firstName: "Bea", lastName: "Neu" },
        },
      ],
      swaps: [
        {
          id: "swap",
          createdAt: "2026-03-03T10:00:00Z",
          decidedAt: "2026-03-04T10:00:00Z",
          status: "ACCEPTED",
        },
      ],
    });
    expect(history.map(({ at }) => at)).toEqual([
      "2026-03-01T10:00:00Z",
      "2026-03-02T10:00:00Z",
      "2026-03-03T10:00:00Z",
      "2026-03-04T10:00:00Z",
      "2026-03-04T10:00:00Z",
      "2026-03-04T10:00:00Z",
    ]);
    expect(history.map(({ label }) => label)).toEqual([
      "state.REQUESTED",
      "state.ACCEPTED",
      "state.SWAP_PENDING",
      "state.REQUESTED",
      "state.ACCEPTED",
      "swap.ACCEPTED",
    ]);
    expect(history[2]?.person).toBeUndefined();
    expect(history[4]?.person).toEqual({ firstName: "Bea", lastName: "Neu" });
  });
  it("does not invent an outcome for unanswered requests and swaps", () => {
    expect(
      positionHistory({
        attempts: [
          {
            id: "pending",
            requestedAt: "2026-03-01T10:00:00Z",
            answeredAt: null,
            state: "REQUESTED",
            person: { firstName: "Anna", lastName: "Alt" },
          },
        ],
        swaps: [
          {
            id: "swap",
            createdAt: "2026-03-02T10:00:00Z",
            decidedAt: null,
            status: "OFFERED",
          },
        ],
      }).map(({ label }) => label),
    ).toEqual(["state.REQUESTED", "state.SWAP_PENDING"]);
  });
});

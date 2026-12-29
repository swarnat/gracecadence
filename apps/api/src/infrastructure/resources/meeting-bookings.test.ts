import { expect, it, vi } from "vitest";
import { createMeetingResourceBookings } from "./meeting-bookings";
import type { Tx } from "./store";

const period = {
  startsAt: new Date("2027-01-06T17:00:00Z"),
  endsAt: new Date("2027-01-06T19:00:00Z"),
};
const booking = { id: "b1", meetingId: "m1", resourceId: "hall", ...period };

/** The port of a parish that switched resources off. */
function disabled() {
  const updateMany = vi.fn(() => Promise.resolve({ count: 1 }));
  const tx = {
    booking: { findMany: () => Promise.resolve([booking]), updateMany },
  } as unknown as Tx;
  const run = <T>(_owner: "resources", work: (tx: Tx) => Promise<T>) =>
    work(tx);
  const port = createMeetingResourceBookings(
    {
      readOwned: run,
      joinOwnedWrite: run,
      lockUntilCommit: () => Promise.resolve(),
    },
    false,
  );
  return { port, updateMany };
}

it("frees removed meetings while resources are switched off", async () => {
  const { port, updateMany } = disabled();
  await port.sync([{ meetingId: "m1", ...period, resourceIds: [] }], null);
  expect(updateMany).toHaveBeenCalledWith({
    where: { id: { in: ["b1"] } },
    data: { status: "CANCELED" },
  });
});

it("keeps booked meetings in place while resources are switched off", async () => {
  const { port, updateMany } = disabled();
  const slot = { meetingId: "m1", ...period, resourceIds: ["hall"] };
  await port.sync([slot], null);
  await expect(
    port.sync([{ ...slot, endsAt: new Date("2027-01-06T20:00:00Z") }], null),
  ).rejects.toEqual(expect.objectContaining({ code: "conflict" }));
  expect(updateMany).not.toHaveBeenCalled();
});

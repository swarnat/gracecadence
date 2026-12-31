import type { PushDevice, PushMessage } from "@gemeinde/backend/notifications";
import { describe, expect, it, vi } from "vitest";
import { createPushUseCases } from "./devices";

const personId = "anna";
const endpoint = "https://fcm.googleapis.com/fcm/send/abc";

/** One unread notification and one device, as the database returns them. */
function setup({ push = true, accepted = true } = {}) {
  const deleteMany = vi.fn().mockResolvedValue({ count: 1 });
  const tx = {
    notification: {
      findUnique: () =>
        Promise.resolve({
          id: "n1",
          personId,
          category: "POST",
          subjectId: "post",
          createdAt: new Date(0),
          readAt: null,
        }),
    },
    notificationPreference: {
      findMany: () =>
        Promise.resolve([{ personId, category: "POST", mail: "NEVER", push }]),
    },
    pushSubscription: {
      findMany: () =>
        Promise.resolve([
          { id: "phone", personId, endpoint, p256dh: "p", auth: "a" },
        ]),
      deleteMany,
    },
  };
  const send = vi
    .fn<(device: PushDevice, message: PushMessage) => Promise<boolean>>()
    .mockResolvedValue(accepted);
  const run = (...args: unknown[]) =>
    (args.at(-1) as (client: typeof tx) => Promise<unknown>)(tx);
  const source = {
    describe: () =>
      Promise.resolve([
        {
          id: "post",
          title: "Geheim",
          detail: "Musik",
          path: "/beitraege/post",
        },
      ]),
  };
  const useCases = createPushUseCases(
    { readOwned: run, writeOwned: run, joinOwnedWrite: run } as never,
    {
      verify: () => () => Promise.resolve(),
      sources: { POST: source, SERVICE: source, TASK: source },
    },
    { publicKey: () => "key", send },
  );
  return { useCases, send, deleteMany };
}

describe("pushing notifications to devices", () => {
  it("sends the stored keys and a neutral message", async () => {
    const { useCases, send, deleteMany } = setup();
    await useCases.push("n1");
    expect(send.mock.calls).toEqual([
      [
        { id: "phone", endpoint, keys: { p256dh: "p", auth: "a" } },
        { id: "n1", category: "POST", path: "/beitraege/post" },
      ],
    ]);
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it("deletes a device that is gone", async () => {
    const { useCases, deleteMany } = setup({ accepted: false });
    await useCases.push("n1");
    expect(deleteMany).toHaveBeenCalledWith({ where: { id: "phone" } });
  });

  it("respects the setting of the category", async () => {
    const { useCases, send } = setup({ push: false });
    await useCases.push("n1");
    expect(send).not.toHaveBeenCalled();
  });
});

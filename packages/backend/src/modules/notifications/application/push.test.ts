import type { PushSubscriptionInput } from "@gemeinde/contracts/notifications";
import { describe, expect, it, vi } from "vitest";
import {
  pushNotification,
  subscribePush,
  unsubscribePush,
  type PushDevice,
  type PushPort,
} from "./push.js";

const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const [anna, ben, post] = [uuid(100), uuid(101), uuid(102)];
const actor = { personId: anna, simulation: false };
const subscription = (
  endpoint = "https://fcm.googleapis.com/fcm/send/abc",
): PushSubscriptionInput => ({
  endpoint,
  keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) },
});

function devices(owners: string[] = []) {
  const rows = owners.map((personId, index) => ({ id: uuid(index), personId }));
  const tx = {
    save(personId: string) {
      rows.unshift({ id: uuid(99), personId });
      return Promise.resolve();
    },
    devices: (personId: string) =>
      Promise.resolve(rows.filter((row) => row.personId === personId)),
    remove(id: string) {
      rows.splice(
        rows.findIndex((row) => row.id === id),
        1,
      );
      return Promise.resolve();
    },
  };
  return {
    rows,
    publicKey: "key",
    inTransaction: <T>(work: (port: typeof tx) => Promise<T>) => work(tx),
  };
}
const subscribe = (
  port: Parameters<typeof subscribePush>[2],
  input = subscription(),
) =>
  subscribePush(
    actor,
    { name: "notifications.subscribe-push.v1", input },
    port,
  );

describe("subscribing devices", () => {
  it("accepts only the push services of browsers", async () => {
    await subscribe(devices());
    await subscribe(
      devices(),
      subscription("https://updates.push.services.mozilla.com/wpush/v2/x"),
    );
    for (const address of [
      "http://fcm.googleapis.com/x",
      "https://127.0.0.1/x",
      "https://fcm.googleapis.com.example.org/x",
      "https://evilfcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://user@fcm.googleapis.com/x",
    ])
      expect(() => subscribe(devices(), subscription(address))).toThrow();
  });
  it("needs a key and no simulation", () => {
    expect(() => subscribe({ ...devices(), publicKey: null })).toThrow(
      /eingerichtet/u,
    );
    expect(() =>
      subscribePush(
        { ...actor, simulation: true },
        { name: "notifications.subscribe-push.v1", input: subscription() },
        devices(),
      ),
    ).toThrow();
  });
  it("drops the oldest device beyond the limit", async () => {
    const port = devices(Array.from({ length: 10 }, () => anna));
    await subscribe(port);
    expect(port.rows).toHaveLength(10);
    expect(port.rows.some(({ id }) => id === uuid(9))).toBe(false);
  });
  it("ends only own subscriptions", async () => {
    const port = devices([anna, ben]);
    const end = (subscriptionId: string) =>
      unsubscribePush(
        actor,
        { name: "notifications.unsubscribe-push.v1", subscriptionId },
        port,
      );
    await end(uuid(1));
    expect(port.rows).toHaveLength(2);
    await end(uuid(0));
    expect(port.rows).toEqual([{ id: uuid(1), personId: ben }]);
  });
});

describe("sending hints", () => {
  const phone: PushDevice = { id: "phone", ...subscription() };
  const laptop: PushDevice = { id: "laptop", ...subscription() };
  const memory = ({
    readAt = null,
    push = true,
    visible = true,
  }: { readAt?: Date | null; push?: boolean; visible?: boolean } = {}) => ({
    load: (id: string) =>
      Promise.resolve({
        id,
        personId: anna,
        category: "POST" as const,
        subjectId: post,
        createdAt: new Date(0),
        readAt,
        push,
      }),
    describe: () =>
      Promise.resolve(
        visible
          ? [{ id: post, title: "Geheim", detail: "Musik", path: "/beitraege" }]
          : [],
      ),
    devices: () => Promise.resolve([phone, laptop]),
    send: vi.fn<PushPort["send"]>().mockResolvedValue(true),
    forget: vi.fn<PushPort["forget"]>().mockResolvedValue(),
  });

  it("reaches every device without naming the record", async () => {
    const port = memory();
    await pushNotification("n1", port);
    expect(port.send.mock.calls).toEqual(
      [phone, laptop].map((device) => [
        device,
        { id: "n1", category: "POST", path: "/beitraege" },
      ]),
    );
    expect(port.forget).not.toHaveBeenCalled();
  });
  it("stays silent for what was read, withdrawn or turned off", async () => {
    for (const state of [
      { readAt: new Date(0) },
      { visible: false },
      { push: false },
    ]) {
      const port = memory(state);
      await pushNotification("n1", port);
      expect(port.send).not.toHaveBeenCalled();
    }
  });
  it("forgets a device that is gone", async () => {
    const port = memory();
    port.send.mockResolvedValueOnce(false);
    await pushNotification("n1", port);
    expect(port.forget.mock.calls).toEqual([["phone"]]);
    expect(port.send).toHaveBeenCalledTimes(2);
  });
  it("tries the other devices before it asks for a repetition", async () => {
    const port = memory();
    port.send.mockRejectedValueOnce(new Error("offline"));
    await expect(pushNotification("n1", port)).rejects.toThrow(/zugestellt/u);
    expect(port.send).toHaveBeenCalledTimes(2);
    expect(port.forget).not.toHaveBeenCalled();
  });
});

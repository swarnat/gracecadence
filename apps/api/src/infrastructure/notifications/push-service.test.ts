import { describe, expect, it, vi } from "vitest";
import { WebPushError } from "web-push";
import { createPushService } from "./push-service";

const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
const device = { id: "phone", endpoint, keys: { p256dh: "p", auth: "a" } };
const message = {
  id: "n1",
  category: "SERVICE",
  path: "/meine-dienste",
} as const;
const settings = {
  privateKey: "1".repeat(64),
  subject: "https://gemeinde.example.org",
};
type Send = NonNullable<Parameters<typeof createPushService>[1]>;
const answer = { statusCode: 201, body: "", headers: {} };
const refusal = (status: number) =>
  new WebPushError("Refused", status, {}, "", endpoint);

describe("push service", () => {
  it("derives the public key and signs a neutral message", async () => {
    const send = vi.fn<Send>().mockResolvedValue(answer);
    const service = createPushService(() => settings, send);
    // An uncompressed point of the curve: 65 bytes beginning with 4.
    const key = Buffer.from(service.publicKey() ?? "", "base64url");
    expect([key.length, key[0]]).toEqual([65, 4]);
    await expect(service.send(device, message)).resolves.toBe(true);
    const [target, payload, options] = send.mock.calls[0] ?? [];
    expect(target).toEqual({ endpoint, keys: device.keys });
    expect(JSON.parse(String(payload))).toEqual({
      id: "n1",
      path: "/meine-dienste",
      text: "Eine Dienstanfrage wartet auf deine Antwort.",
    });
    expect(options?.vapidDetails).toMatchObject({
      subject: settings.subject,
      publicKey: service.publicKey(),
    });
  });

  it("recognises ended subscriptions and passes on other failures", async () => {
    const send = vi.fn<Send>();
    const service = createPushService(() => settings, send);
    for (const status of [404, 410]) {
      send.mockRejectedValueOnce(refusal(status));
      await expect(service.send(device, message)).resolves.toBe(false);
    }
    send.mockRejectedValueOnce(refusal(503));
    await expect(service.send(device, message)).rejects.toThrow("Refused");
  });

  it("sends nothing without a key", async () => {
    const send = vi.fn<Send>();
    const service = createPushService(
      () => ({ subject: settings.subject }),
      send,
    );
    expect(service.publicKey()).toBeNull();
    await service.send(device, message);
    expect(send).not.toHaveBeenCalled();
  });
});

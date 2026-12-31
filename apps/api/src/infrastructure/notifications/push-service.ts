import { createECDH } from "node:crypto";
import type { PushDevice, PushMessage } from "@gemeinde/backend/notifications";
import type { NotificationCategory } from "@gemeinde/contracts/notifications";
import { days, second } from "@gemeinde/foundation";
import { sendNotification, WebPushError } from "web-push";

type Send = typeof sendNotification;

/** Neutral, because the hint also appears on a locked screen. */
const texts: Record<NotificationCategory, string> = {
  POST: "Es gibt Neues aus einer deiner Gruppen.",
  SERVICE: "Eine Dienstanfrage wartet auf deine Antwort.",
  TASK: "Eine Aufgabe wartet auf dich.",
};

/** Answers of a push service for a subscription that has ended. */
const gone = new Set([404, 410]);

/** Both halves of the key, as browsers and push services expect them. */
function keyPair(secret: string) {
  const pair = createECDH("prime256v1");
  const privateKey = Buffer.from(secret, "hex");
  pair.setPrivateKey(privateKey);
  return {
    publicKey: pair.getPublicKey().toString("base64url"),
    privateKey: privateKey.toString("base64url"),
  };
}

/**
 * Sends messages through the push services of the browsers. They are encrypted
 * for the device. Without a private key the installation sends none.
 */
export function createPushService(
  settings: () => { privateKey?: string; subject: string },
  send: Send = sendNotification,
) {
  const keys = () => {
    const { privateKey } = settings();
    return privateKey ? keyPair(privateKey) : null;
  };
  return {
    publicKey: () => keys()?.publicKey ?? null,
    /** False if the device no longer takes messages. */
    async send(
      device: PushDevice,
      { id, category, path }: PushMessage,
    ): Promise<boolean> {
      const pair = keys();
      if (!pair) return true;
      const { endpoint, keys: target } = device;
      const message = { id, path, text: texts[category] };
      try {
        await send({ endpoint, keys: target }, JSON.stringify(message), {
          vapidDetails: { subject: settings().subject, ...pair },
          TTL: days(1) / second,
          timeout: 10 * second,
        });
        return true;
      } catch (error) {
        if (error instanceof WebPushError && gone.has(error.statusCode))
          return false;
        throw error;
      }
    },
  };
}
export type PushService = ReturnType<typeof createPushService>;

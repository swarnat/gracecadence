import {
  listPushDevices,
  pushNotification,
  subscribePush,
  unsubscribePush,
  type PushTransaction,
} from "@gemeinde/backend/notifications";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  NotificationsSubscribePushCommand,
  NotificationsUnsubscribePushCommand,
} from "@gemeinde/contracts/notifications";
import type { NotificationDatabase, NotificationPorts, Tx } from "./ports";
import type { PushService } from "./push-service";
import { chosenChannels, describe } from "./records";

const latest = [{ createdAt: "desc" }, { id: "asc" }] as const;
const devicesOf = (tx: Tx, personId: string) =>
  tx.pushSubscription.findMany({ where: { personId }, orderBy: [...latest] });

const store = (tx: Tx): PushTransaction => ({
  async save(personId, { endpoint, keys }) {
    const device = { personId, ...keys, createdAt: new Date() };
    await tx.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, ...device },
      update: device,
    });
  },
  devices: (personId) => devicesOf(tx, personId),
  async remove(id) {
    await tx.pushSubscription.delete({ where: { id } });
  },
});

/** The devices of a person that show hints. */
export function createPushUseCases(
  db: NotificationDatabase,
  ports: NotificationPorts,
  service: PushService,
) {
  const writes = (actor: AccountActor) => ({
    publicKey: service.publicKey(),
    inTransaction: <T>(work: (tx: PushTransaction) => Promise<T>) =>
      db.writeOwned(
        "notifications",
        actor.personId,
        (tx) => work(store(tx)),
        ports.verify(actor),
      ),
  });
  const devices = (personId: string) =>
    db.readOwned("notifications", (tx) => devicesOf(tx, personId));
  return {
    subscribe: (
      actor: AccountActor,
      command: NotificationsSubscribePushCommand,
    ) => subscribePush(actor, command, writes(actor)),
    unsubscribe: (
      actor: AccountActor,
      command: NotificationsUnsubscribePushCommand,
    ) => unsubscribePush(actor, command, writes(actor)),
    list: (actor: AccountActor) =>
      listPushDevices(actor, { publicKey: service.publicKey(), devices }),
    /** Shows a notification on the devices of its person. */
    push: (notificationId: string) =>
      pushNotification(notificationId, {
        describe: describe(ports.sources),
        load: (id) =>
          db.readOwned("notifications", async (tx) => {
            const stored = await tx.notification.findUnique({ where: { id } });
            if (!stored) return null;
            const { personId, category } = stored;
            const channelsOf = await chosenChannels(tx, { personId, category });
            return { ...stored, push: channelsOf(personId, category).push };
          }),
        devices: async (personId) =>
          (await devices(personId)).map(({ id, endpoint, p256dh, auth }) => ({
            id,
            endpoint,
            keys: { p256dh, auth },
          })),
        send: (device, message) => service.send(device, message),
        forget: (id) =>
          db.writeOwned("notifications", null, async (tx) => {
            await tx.pushSubscription.deleteMany({ where: { id } });
          }),
      }),
  };
}
export type PushUseCases = ReturnType<typeof createPushUseCases>;

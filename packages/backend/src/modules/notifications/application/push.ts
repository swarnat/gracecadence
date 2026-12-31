import {
  notificationsSubscribePushCommand,
  notificationsUnsubscribePushCommand,
  type NotificationCategory,
  type NotificationsSubscribePushCommand,
  type NotificationsUnsubscribePushCommand,
  type PushDevices,
  type PushSubscriptionInput,
} from "@gemeinde/contracts/notifications";
import { assertWritable, parseInput, UseCaseError } from "@gemeinde/foundation";
import type { NotificationActor } from "./notifications.js";
import {
  withSubjects,
  type StoredNotification,
  type SubjectReads,
} from "./subjects.js";

const devicesPerPerson = 10;
const done = { ok: true } as const;

export interface PushTransaction {
  /** Stores the device for the person, also if it belonged to another one. */
  save(personId: string, input: PushSubscriptionInput): Promise<void>;
  /** The devices of the person, latest first. */
  devices(personId: string): Promise<{ id: string }[]>;
  remove(id: string): Promise<void>;
}
type PushWrites = {
  inTransaction<T>(work: (tx: PushTransaction) => Promise<T>): Promise<T>;
};

export function subscribePush(
  actor: NotificationActor,
  command: NotificationsSubscribePushCommand,
  port: PushWrites & { publicKey: string | null },
) {
  const { input } = parseInput(notificationsSubscribePushCommand, command);
  assertWritable(actor);
  if (!port.publicKey)
    throw UseCaseError.conflict(
      "Hinweise auf Geräten sind nicht eingerichtet.",
    );
  return port.inTransaction(async (tx) => {
    await tx.save(actor.personId, input);
    const devices = await tx.devices(actor.personId);
    for (const { id } of devices.slice(devicesPerPerson)) await tx.remove(id);
    return done;
  });
}

export function unsubscribePush(
  actor: NotificationActor,
  command: NotificationsUnsubscribePushCommand,
  port: PushWrites,
) {
  const { subscriptionId } = parseInput(
    notificationsUnsubscribePushCommand,
    command,
  );
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const devices = await tx.devices(actor.personId);
    if (devices.some(({ id }) => id === subscriptionId))
      await tx.remove(subscriptionId);
    return done;
  });
}

export async function listPushDevices(
  actor: NotificationActor,
  port: {
    publicKey: string | null;
    devices(
      personId: string,
    ): Promise<{ id: string; endpoint: string; createdAt: Date }[]>;
  },
): Promise<PushDevices> {
  const devices = await port.devices(actor.personId);
  return {
    publicKey: port.publicKey,
    devices: devices.map(({ id, endpoint, createdAt }) => ({
      id,
      endpoint,
      createdAt: createdAt.toISOString(),
    })),
  };
}

export type PushDevice = { id: string } & PushSubscriptionInput;
/** Names nobody and nothing, because locked screens show it. */
export type PushMessage = {
  id: string;
  category: NotificationCategory;
  path: string;
};
export interface PushPort extends SubjectReads {
  load(
    id: string,
  ): Promise<(StoredNotification & { personId: string; push: boolean }) | null>;
  devices(personId: string): Promise<PushDevice[]>;
  /** False if the device no longer takes messages. */
  send(device: PushDevice, message: PushMessage): Promise<boolean>;
  forget(deviceId: string): Promise<void>;
}

/**
 * Shows a notification on the devices of its person, unless it was read or
 * withdrawn. Fails if a device could not be reached, so that the job repeats
 * it. Devices replace a message that they already show.
 */
export async function pushNotification(id: string, port: PushPort) {
  const stored = await port.load(id);
  if (!stored?.push || stored.readAt) return;
  const [shown] = await withSubjects(stored.personId, [stored], port);
  if (!shown) return;
  const { category, subject } = shown;
  const failures: unknown[] = [];
  for (const device of await port.devices(stored.personId))
    try {
      if (!(await port.send(device, { id, category, path: subject.path })))
        await port.forget(device.id);
    } catch (error) {
      failures.push(error);
    }
  if (failures.length)
    throw new AggregateError(failures, "Hinweise wurden nicht zugestellt.");
}

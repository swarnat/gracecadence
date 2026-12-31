import type { Permission } from "@gemeinde/contracts/access";
import {
  notificationDefaults,
  notificationCategory,
  notificationsListQuery,
  notificationsMarkReadCommand,
  notificationsUpdateSettingCommand,
  type NotificationPage,
  type NotificationSetting,
  type NotificationsListQuery,
  type NotificationsMarkReadCommand,
  type NotificationsUpdateSettingCommand,
} from "@gemeinde/contracts/notifications";
import {
  assertWritable,
  pageWindow,
  parseInput,
  slicePage,
  UseCaseError,
  type Clock,
  type Principal,
} from "@gemeinde/foundation";
import { retention } from "../domain/digest-rules.js";
import {
  withSubjects,
  type StoredNotification,
  type SubjectReads,
} from "./subjects.js";

const notificationPageSize = 20;
/** The counter stops there. */
const countedAtMost = 99;

export type NotificationActor = Pick<Principal<Permission>, "simulation"> & {
  personId: string;
};
export interface NotificationReads extends SubjectReads {
  /** The latest notifications of the person first. */
  list(
    personId: string,
    selection: { unread: boolean; since: Date } & ReturnType<typeof pageWindow>,
  ): Promise<StoredNotification[]>;
}
interface NotificationWrites extends Clock {
  markRead(
    personId: string,
    ids: readonly string[] | undefined,
    at: Date,
  ): Promise<void>;
  saveSetting(personId: string, setting: NotificationSetting): Promise<void>;
}

const done = { ok: true } as const;
const since = (clock: Clock) => new Date(+clock.now() - retention);

export async function listNotifications(
  actor: NotificationActor,
  query: NotificationsListQuery,
  port: NotificationReads & Clock,
): Promise<NotificationPage> {
  const {
    filter: { page },
  } = parseInput(notificationsListQuery, query);
  const { items, hasMore } = slicePage(
    await port.list(actor.personId, {
      unread: false,
      since: since(port),
      ...pageWindow((page - 1) * notificationPageSize, notificationPageSize),
    }),
    notificationPageSize,
  );
  const shown = await withSubjects(actor.personId, items, port);
  return {
    notifications: shown.map(
      ({ id, category, createdAt, readAt, subject }) => ({
        ...subject,
        id,
        category,
        createdAt: createdAt.toISOString(),
        readAt: readAt?.toISOString() ?? null,
      }),
    ),
    hasMore,
  };
}

export async function countUnreadNotifications(
  actor: NotificationActor,
  port: NotificationReads & Clock,
) {
  let count = 0;
  for (let offset = 0; count < countedAtMost; offset += countedAtMost) {
    const unread = await port.list(actor.personId, {
      unread: true,
      since: since(port),
      offset,
      limit: countedAtMost,
    });
    // Those about records that the person cannot see any more do not count.
    count += (await withSubjects(actor.personId, unread, port)).length;
    if (unread.length < countedAtMost) break;
  }
  return Math.min(count, countedAtMost);
}

export async function markNotificationsRead(
  actor: NotificationActor,
  command: NotificationsMarkReadCommand,
  port: Pick<NotificationWrites, "markRead" | "now">,
) {
  const { input } = parseInput(notificationsMarkReadCommand, command);
  assertWritable(actor);
  await port.markRead(actor.personId, input.ids, port.now());
  return done;
}

/** Every category, with the preset where the person chose nothing. */
export async function listNotificationSettings(
  actor: NotificationActor,
  port: { settings(personId: string): Promise<NotificationSetting[]> },
): Promise<NotificationSetting[]> {
  const chosen = new Map(
    (await port.settings(actor.personId)).map((setting) => [
      setting.category,
      setting,
    ]),
  );
  return notificationCategory.options.map((category) => ({
    category,
    ...notificationDefaults[category],
    ...chosen.get(category),
  }));
}

export async function updateNotificationSetting(
  actor: NotificationActor,
  command: NotificationsUpdateSettingCommand,
  port: Pick<NotificationWrites, "saveSetting">,
) {
  const { input } = parseInput(notificationsUpdateSettingCommand, command);
  assertWritable(actor);
  const mailable = notificationDefaults[input.category].mail !== null;
  if (mailable !== (input.mail !== null))
    throw UseCaseError.invalid(
      "Diese E-Mail-Einstellung gibt es für den Bereich nicht.",
    );
  await port.saveSetting(actor.personId, input);
  return done;
}

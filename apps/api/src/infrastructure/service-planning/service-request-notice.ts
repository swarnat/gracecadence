import type {
  NotificationSource,
  Notifier,
} from "@gemeinde/contracts/notifications";
import type { Database } from "../../database";
import { activeEvents } from "../../event-view";

const requested = 1;
const reminded = 2;

/** Hints at a service request in the app; its mail goes out on its own. */
export const noticeRequest = (
  notifier: Notifier,
  { id, personId }: { id: string; personId: string },
  reminder = false,
) =>
  notifier.notify({
    category: "SERVICE",
    subjectId: id,
    version: reminder ? reminded : requested,
    personIds: [personId],
  });

/** Requests appear in the notifications for as long as they are open. */
export const createServiceNotifications = (
  db: Database,
): NotificationSource => ({
  async describe(personId, attemptIds) {
    const now = new Date();
    const attempts = await db
      .readClient("service-planning")
      .assignmentAttempt.findMany({
        where: {
          id: { in: [...attemptIds] },
          personId,
          state: "REQUESTED",
          supersededAt: null,
          expiresAt: { gt: now },
          position: { archivedAt: null, event: activeEvents },
        },
        select: {
          id: true,
          position: {
            select: {
              service: { select: { name: true } },
              event: {
                select: { appointment: { select: { title: true } } },
              },
            },
          },
        },
      });
    return attempts.map(({ id, position: { service, event } }) => ({
      id,
      title: "Dienstanfrage: " + service.name,
      detail: event.appointment.title,
      path: "/meine-dienste",
    }));
  },
});

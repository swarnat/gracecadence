import type { Database } from "../../database";
import {
  describeAppointment,
  type Mail,
  type Message,
  type ScheduledAppointment,
} from "../../mail";

type ServiceRequest = {
  to: string;
  attemptId: string;
  service: string;
  appointment: ScheduledAppointment;
  reminder: boolean;
  reconfirm?: boolean;
};

const reminderPrefix = "reminder:";

function subjectPrefix({ reminder, reconfirm }: ServiceRequest) {
  if (reminder) return "Erinnerung: ";
  return reconfirm ? "Erneute Bestätigung: " : "Dienstanfrage: ";
}

/** The mail asking a person to answer a service request. */
export function serviceRequestMessage(
  mail: Pick<Mail, "serviceLink">,
  request: ServiceRequest,
): Message {
  const { service, appointment } = request;
  return {
    to: request.to,
    subject: subjectPrefix(request) + service,
    text:
      service +
      " · " +
      appointment.title +
      "\n" +
      describeAppointment(appointment) +
      (request.reconfirm
        ? "\n\nBitte bestätige deinen Einsatz erneut.\n"
        : "\n\nBitte gib eine Rückmeldung.\n") +
      mail.serviceLink(request.attemptId),
  };
}

/** The open request the mail belongs to, if it can still be answered. */
function openRequest(db: Database, id: string, to: string, now: Date) {
  return db.readClient("service-planning").assignmentAttempt.findFirst({
    where: {
      id,
      state: "REQUESTED",
      supersededAt: null,
      expiresAt: { gt: now },
      person: { archivedAt: null, email: to },
      position: {
        archivedAt: null,
        event: {
          archivedAt: null,
          eventGroup: { archivedAt: null },
          appointment: { archivedAt: null, startsAt: { gt: now } },
        },
      },
    },
    select: {
      reconfirm: true,
      position: {
        select: {
          service: { select: { name: true } },
          event: { select: { appointment: { include: { venue: true } } } },
        },
      },
    },
  });
}

/**
 * Service request and reminder mails are rendered from the current request
 * when they are sent. A withdrawn or answered request cancels the mail.
 */
export function registerServiceRequestMail(db: Database, mail: Mail) {
  mail.registerCurrentMessage(async ({ key, attemptId }, queued, now) => {
    const attempt = await openRequest(db, attemptId, queued.to, now);
    if (!attempt) return null;
    return serviceRequestMessage(mail, {
      to: queued.to,
      attemptId,
      service: attempt.position.service.name,
      appointment: attempt.position.event.appointment,
      reminder: key.startsWith(reminderPrefix),
      reconfirm: attempt.reconfirm,
    });
  });
}

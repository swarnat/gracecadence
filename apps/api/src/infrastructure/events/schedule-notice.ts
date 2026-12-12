import type { EventTransaction } from "@gemeinde/backend/events";
import type { AppConfig } from "../../config";
import type { EventRow } from "../../event-view";
import { describeAppointment, type Mail } from "../../mail";
import { scheduleCanceledMail, scheduleMail } from "../../mail-kinds";

export type QueueScheduleNotice =
  EventTransaction<EventRow>["queueScheduleNotice"];

const notices = {
  changed: {
    kind: scheduleMail,
    subject: "Termin geändert: ",
    intro: "Dein Einsatz hat eine neue Zeit oder einen neuen Ort.\n\n",
  },
  canceled: {
    kind: scheduleCanceledMail,
    subject: "Termin abgesagt: ",
    intro: "Dieser Termin wurde abgesagt.\n\n",
  },
} as const;

function reconfirmText(answerLinks: string[] | undefined) {
  if (!answerLinks?.length) return "";
  return (
    "Bitte bestätige deinen Einsatz erneut.\n" + answerLinks.join("\n") + "\n\n"
  );
}

/** Queues the mail that tells a person about a moved or canceled event. */
export function scheduleNotices(
  mail: Mail,
  config: AppConfig,
): QueueScheduleNotice {
  return async ({ id, appointment }, { personId, email, reconfirmIds }) => {
    const notice = appointment.archivedAt ? notices.canceled : notices.changed;
    const answerLinks = reconfirmIds?.map((id) => mail.serviceLink(id));
    await mail.enqueue(
      notice.kind.key({
        eventId: id,
        version: appointment.scheduleVersion,
        personId,
      }),
      {
        to: email,
        recipientId: personId,
        subject: notice.subject + appointment.title,
        text:
          notice.intro +
          describeAppointment(appointment) +
          "\n\n" +
          reconfirmText(answerLinks) +
          new URL("/meine-dienste", config.env.APP_URL).href,
      },
    );
  };
}

import type { NotificationSubject } from "@gemeinde/contracts/notifications";

/** The mail about one or several records; it never contains their text. */
export function notificationMessage(
  subjects: readonly NotificationSubject[],
  page: (path: string) => string,
) {
  const [first, ...others] = subjects;
  const entries = subjects.map(
    ({ title, detail, path }) => `${title}\n${detail}\n${page(path)}`,
  );
  return {
    subject:
      first && !others.length
        ? `${first.detail}: ${first.title}`
        : `${subjects.length} Neuigkeiten für dich`,
    text: [
      "Hallo,",
      others.length ? "es gibt Neuigkeiten:" : "es gibt eine Neuigkeit:",
      ...entries,
      `Wie oft du solche E-Mails bekommst, stellst du unter „Mein Konto“ ein:\n${page("/konto")}`,
    ].join("\n\n"),
  };
}

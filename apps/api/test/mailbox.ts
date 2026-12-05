import { setTimeout as delay } from "node:timers/promises";

export interface MailHeader {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

export async function messages(mailUrl: string) {
  const response = await fetch(mailUrl + "/api/v1/messages?limit=250");
  if (!response.ok) throw new Error("Mailpit: " + response.status);
  const payload = (await response.json()) as { messages?: MailHeader[] };
  return payload.messages ?? [];
}

export async function matchingMail(
  mailUrl: string,
  recipient: string,
  subject: string,
) {
  return (await messages(mailUrl)).filter(
    (message) =>
      message.Subject === subject &&
      message.To.some((address) => address.Address === recipient),
  );
}

export async function mailText(
  mailUrl: string,
  recipient: string,
  subject: string,
) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const [match] = await matchingMail(mailUrl, recipient, subject);
    if (match) {
      const response = await fetch(mailUrl + "/api/v1/message/" + match.ID);
      if (response.ok)
        return ((await response.json()) as { Text: string }).Text.trim();
    }
    await delay(150);
  }
  throw new Error("Mail fehlt: " + subject + " an " + recipient);
}

export function linkFrom(text: string) {
  const link = text.match(/https?:\/\/[^\s]+#token=[\w-]+/);
  if (!link) throw new Error("Antwortlink fehlt in der E-Mail.");
  return link[0];
}

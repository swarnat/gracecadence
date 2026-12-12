import { waitFor } from "./support/wait";

export interface MailHeader {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

async function list(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Mailpit: " + response.status);
  const payload = (await response.json()) as { messages?: MailHeader[] };
  return payload.messages ?? [];
}

/**
 * All messages to the recipient. The search reads every message instead of
 * the newest page only, so a mailbox shared by many test files never hides
 * an older message.
 */
export async function mailsTo(mailUrl: string, recipient: string) {
  const query = new URLSearchParams({
    query: `to:"${recipient}"`,
    limit: "1000",
  });
  return (await list(mailUrl + "/api/v1/search?" + query.toString())).filter(
    (message) => message.To.some(({ Address }) => Address === recipient),
  );
}

export async function matchingMail(
  mailUrl: string,
  recipient: string,
  subject: string,
) {
  return (await mailsTo(mailUrl, recipient)).filter(
    (message) => message.Subject === subject,
  );
}

export async function mailText(
  mailUrl: string,
  recipient: string,
  subject: string,
) {
  return waitFor(
    async () => {
      const [match] = await matchingMail(mailUrl, recipient, subject);
      if (!match) return undefined;
      const response = await fetch(mailUrl + "/api/v1/message/" + match.ID);
      return (
        response.ok && ((await response.json()) as { Text: string }).Text.trim()
      );
    },
    "Mail fehlt: " + subject + " an " + recipient,
  );
}

export function linkFrom(text: string) {
  const link = text.match(/https?:\/\/[^\s]+#token=[\w-]+/);
  if (!link) throw new Error("Antwortlink fehlt in der E-Mail.");
  return link[0];
}

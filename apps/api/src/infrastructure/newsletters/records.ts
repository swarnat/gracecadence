import type { NewsletterGroup } from "@gemeinde/backend/newsletters";
import { sameText } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import type { Tx } from "./ports";

const groupSelect = {
  id: true,
  name: true,
  campusId: true,
  state: true,
  type: { select: { purpose: true } },
} satisfies Prisma.GroupSelect;

const groupOf = ({
  type: { purpose },
  ...group
}: Prisma.GroupGetPayload<{
  select: typeof groupSelect;
}>): NewsletterGroup => ({
  ...group,
  purpose,
});

export async function groups(tx: Tx, where?: Prisma.GroupWhereInput) {
  const rows = await tx.group.findMany({
    where,
    select: groupSelect,
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return rows.map(groupOf);
}

export async function newsletters(tx: Tx, where?: Prisma.NewsletterWhereInput) {
  const rows = await tx.newsletter.findMany({
    where,
    include: { group: { select: groupSelect } },
    orderBy: [{ name: "asc" }, { id: "asc" }],
  });
  return rows.map(({ group, ...row }) => ({
    ...row,
    group: group && groupOf(group),
  }));
}
export const loadNewsletter = async (tx: Tx, id: string) =>
  (await newsletters(tx, { id }))[0] ?? null;

export const loadIssue = (tx: Tx, id: string) =>
  tx.newsletterIssue.findUnique({
    where: { id },
    select: { id: true, state: true, revision: true, newsletterId: true },
  });

/** The address of somebody who is still active. */
export async function addressOf(tx: Tx, personId: string) {
  const person = await tx.person.findFirst({
    where: { id: personId, archivedAt: null },
    select: { email: true },
  });
  return person?.email ?? null;
}

/** Whoever gets mails: confirmed and, with a profile, still active. */
export const receiving = {
  confirmedAt: { not: null },
  OR: [{ personId: null }, { person: { archivedAt: null } }],
} satisfies Prisma.NewsletterSubscriptionWhereInput;

/** Subscriptions whose mails go to the address, by guests and by profiles. */
export const deliveringTo = (email: string) => {
  const theirs = sameText(email);
  return {
    OR: [{ email: theirs }, { person: { email: theirs } }],
  } satisfies Prisma.NewsletterSubscriptionWhereInput;
};

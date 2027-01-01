import type {
  IssueTransaction,
  NewsletterTransaction,
} from "@gemeinde/backend/newsletters";
import { systemClock } from "@gemeinde/foundation";
import type { NewsletterPorts, Tx } from "./ports";
import {
  addressOf,
  deliveringTo,
  groups,
  loadIssue,
  loadNewsletter,
  receiving,
} from "./records";

export const newsletterWrites = (
  tx: Tx,
  ports: NewsletterPorts,
): NewsletterTransaction => ({
  loadGroup: async (id) => (await groups(tx, { id }))[0] ?? null,
  loadNewsletter: (id) => loadNewsletter(tx, id),
  hasIssues: async (newsletterId) =>
    !!(await tx.newsletterIssue.findFirst({
      where: { newsletterId },
      select: { id: true },
    })),
  create: (data) => tx.newsletter.create({ data, select: { id: true } }),
  async update(id, input) {
    await tx.newsletter.update({
      where: { id },
      data: { ...input, revision: { increment: 1 } },
    });
  },
  async setArchived(id, archived) {
    await tx.newsletter.update({
      where: { id },
      data: {
        archivedAt: archived ? systemClock.now() : null,
        revision: { increment: 1 },
      },
    });
    if (!archived) return;
    // An issue on its way ends here and does not come back much later.
    await tx.newsletterIssue.updateMany({
      where: { newsletterId: id, state: "SENDING" },
      data: { state: "SENT" },
    });
    const issues = await tx.newsletterIssue.findMany({
      where: { newsletterId: id, state: "SENT" },
      select: { id: true },
    });
    for (const issue of issues) await ports.mails.cancel(issue.id);
  },
  async removeAddress(newsletterId, email) {
    await tx.newsletterSubscription.deleteMany({
      where: { newsletterId, ...deliveringTo(ports, email) },
    });
  },
});

async function setImages(tx: Tx, issueId: string, imageIds: string[]) {
  await tx.newsletterIssueImage.deleteMany({ where: { issueId } });
  for (const imageId of imageIds)
    await tx.newsletterIssueImage.create({ data: { issueId, imageId } });
}

export const issueWrites = (
  tx: Tx,
  ports: NewsletterPorts,
): IssueTransaction => ({
  loadNewsletter: (id) => loadNewsletter(tx, id),
  loadIssue: (id) => loadIssue(tx, id),
  async imagesOf(groupId, imageIds) {
    const images = await tx.image.findMany({
      where: { groupId, id: { in: imageIds } },
      select: { id: true },
    });
    return images.map(({ id }) => id);
  },
  async createIssue(newsletterId, input, imageIds) {
    const issue = await tx.newsletterIssue.create({
      data: { ...input, newsletterId },
      select: { id: true },
    });
    await setImages(tx, issue.id, imageIds);
    return issue;
  },
  async updateIssue(id, input, imageIds) {
    await tx.newsletterIssue.update({
      where: { id },
      data: {
        ...input,
        updatedAt: systemClock.now(),
        revision: { increment: 1 },
      },
    });
    await setImages(tx, id, imageIds);
  },
  hasWaitingMails: (id) => ports.mails.areWaiting(id),
  async removeIssue(id) {
    await tx.newsletterIssueImage.deleteMany({ where: { issueId: id } });
    await tx.newsletterIssue.delete({ where: { id } });
  },
  hasSubscribers: async (newsletterId) =>
    !!(await tx.newsletterSubscription.findFirst({
      where: { newsletterId, ...receiving },
      select: { id: true },
    })),
  async startSending(id) {
    await tx.newsletterIssue.update({
      where: { id },
      data: {
        state: "SENDING",
        sentAt: systemClock.now(),
        updatedAt: systemClock.now(),
        revision: { increment: 1 },
      },
    });
    await ports.queueIssue(id);
  },
  addressOf: (personId) => addressOf(tx, personId),
  queueTest: (issueId, to, recipientId) =>
    ports.mails.test(issueId, { to, recipientId }),
});

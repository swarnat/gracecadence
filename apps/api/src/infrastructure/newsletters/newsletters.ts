import {
  archiveNewsletter,
  createIssue,
  createNewsletter,
  deleteIssue,
  getIssue,
  listIssues,
  listNewsletters,
  newsletterImageUses,
  removeAddress,
  sendIssue,
  sendTest,
  updateIssue,
  updateNewsletter,
  type IssueTransaction,
  type NewsletterActor,
  type NewsletterTransaction,
} from "@gemeinde/backend/newsletters";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type { ImageUsage } from "@gemeinde/contracts/images";
import type {
  NewsletterIssuesGetQuery,
  NewsletterIssuesListQuery,
  NewslettersReadImageQuery,
} from "@gemeinde/contracts/newsletters";
import { richText } from "@gemeinde/contracts/rich-text";
import { requireFound } from "@gemeinde/foundation";
import type { NewsletterDatabase, NewsletterPorts, Tx } from "./ports";
import { groups, loadNewsletter, newsletters } from "./records";
import { issueWrites, newsletterWrites } from "./writes";

type Writes = {
  inTransaction<T>(
    work: (tx: NewsletterTransaction & IssueTransaction) => Promise<T>,
  ): Promise<T>;
};
const instant = (value: Date | null) => value?.toISOString() ?? null;
const summary = {
  id: true,
  subject: true,
  state: true,
  revision: true,
  updatedAt: true,
  sentAt: true,
  recipients: true,
} as const;
const dated = <Row extends { updatedAt: Date; sentAt: Date | null }>(
  row: Row,
) => ({
  ...row,
  updatedAt: row.updatedAt.toISOString(),
  sentAt: instant(row.sentAt),
});

async function managedNewsletters(tx: Tx) {
  const rows = await newsletters(tx);
  const count = (newsletterId: string, person: null | { archivedAt: null }) =>
    tx.newsletterSubscription.count({
      where: {
        newsletterId,
        confirmedAt: { not: null },
        ...(person ? { person } : { personId: null }),
      },
    });
  const listed = [];
  for (const row of rows) {
    const { id, name, description, isPublic, revision, group } = row;
    listed.push({
      id,
      name,
      description,
      isPublic,
      revision,
      group,
      archivedAt: instant(row.archivedAt),
      subscribers: {
        people: await count(id, { archivedAt: null }),
        guests: await count(id, null),
      },
    });
  }
  return listed;
}

function newsletterCommands(db: NewsletterDatabase, ports: NewsletterPorts) {
  /** Hands the use case its rights and the transaction. */
  const command =
    <Command, Result>(
      run: (actor: NewsletterActor, command: Command, port: Writes) => Result,
    ) =>
    (actor: AccountActor, input: Command) =>
      run(ports.principal(actor), input, {
        inTransaction: (work) =>
          db.writeOwned(
            "newsletters",
            actor.personId,
            (tx) =>
              work({
                ...newsletterWrites(tx, ports),
                ...issueWrites(tx, ports),
              }),
            ports.verify(actor),
          ),
      });
  return {
    create: command(createNewsletter),
    update: command(updateNewsletter),
    archive: command(archiveNewsletter),
    removeAddress: command(removeAddress),
    createIssue: command(createIssue),
    updateIssue: command(updateIssue),
    deleteIssue: command(deleteIssue),
    sendTest: command(sendTest),
    sendIssue: command(sendIssue),
  };
}

function newsletterReads(db: NewsletterDatabase, ports: NewsletterPorts) {
  const read = <T>(work: (tx: Tx) => Promise<T>) =>
    db.readOwned("newsletters", work);
  return {
    list: (actor: AccountActor) =>
      read((tx) =>
        listNewsletters(ports.principal(actor), {
          listNewsletters: () => managedNewsletters(tx),
          listGroups: () => groups(tx),
        }),
      ),
    listIssues: (actor: AccountActor, query: NewsletterIssuesListQuery) =>
      read((tx) =>
        listIssues(ports.principal(actor), query, {
          loadNewsletter: (id) => loadNewsletter(tx, id),
          async listIssues(newsletterId, { offset, limit }) {
            const rows = await tx.newsletterIssue.findMany({
              where: { newsletterId },
              select: summary,
              orderBy: [{ createdAt: "desc" }, { id: "asc" }],
              skip: offset,
              take: limit,
            });
            return rows.map(dated);
          },
        }),
      ),
    getIssue: (actor: AccountActor, query: NewsletterIssuesGetQuery) =>
      read((tx) =>
        getIssue(ports.principal(actor), query, {
          loadNewsletter: (id) => loadNewsletter(tx, id),
          async readIssue(id) {
            const row = await tx.newsletterIssue.findUnique({
              where: { id },
              select: { ...summary, text: true, newsletterId: true },
            });
            if (!row) return null;
            const { newsletterId, text, ...issue } = row;
            return {
              newsletterId,
              issue: { ...dated(issue), text: richText.parse(text) },
            };
          },
        }),
      ),
  };
}

function newsletterImages(db: NewsletterDatabase, ports: NewsletterPorts) {
  const read = <T>(work: (tx: Tx) => Promise<T>) =>
    db.readOwned("newsletters", work);
  const uses = (actor: AccountActor, imageId: string) =>
    read(async (tx) =>
      newsletterImageUses(
        ports.principal(actor),
        await tx.newsletterIssue.findMany({
          where: { images: { some: { imageId } } },
          select: { id: true, subject: true, newsletterId: true },
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        }),
        await newsletters(tx, {
          issues: { some: { images: { some: { imageId } } } },
        }),
      ),
    );
  return {
    /** Images of what was sent are public, because mail programs load them. */
    readImage: async ({ issueId, imageId }: NewslettersReadImageQuery) => {
      const used = await read((tx) =>
        tx.newsletterIssueImage.findFirst({
          where: { issueId, imageId, issue: { state: { not: "DRAFT" } } },
          select: { id: true },
        }),
      );
      requireFound(used);
      return requireFound(await ports.readImage(imageId));
    },
    imageUsage: {
      readable: async (actor, imageId) =>
        (await uses(actor, imageId)).some(({ locked }) => !locked),
      uses,
    } satisfies ImageUsage,
  };
}

export const createNewsletterUseCases = (
  db: NewsletterDatabase,
  ports: NewsletterPorts,
) => ({
  ...newsletterCommands(db, ports),
  ...newsletterReads(db, ports),
  ...newsletterImages(db, ports),
});
export type NewsletterUseCases = ReturnType<typeof createNewsletterUseCases>;

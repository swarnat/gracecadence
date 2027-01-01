import {
  newsletterIssuesCreateCommand,
  newsletterIssuesDeleteCommand,
  newsletterIssuesSendCommand,
  newsletterIssuesTestCommand,
  newsletterIssuesUpdateCommand,
  type NewsletterIssue,
  type NewsletterIssueInput,
  type NewsletterIssueList,
  type NewsletterIssuesCreateCommand,
  type NewsletterIssuesDeleteCommand,
  type NewsletterIssuesGetQuery,
  type NewsletterIssuesListQuery,
  type NewsletterIssuesSendCommand,
  type NewsletterIssuesTestCommand,
  type NewsletterIssuesUpdateCommand,
} from "@gemeinde/contracts/newsletters";
import { richTextImages } from "@gemeinde/contracts/rich-text";
import {
  assertRevision,
  assertWritable,
  pageWindow,
  parseInput,
  requireFound,
  slicePage,
  UseCaseError,
} from "@gemeinde/foundation";
import type { ImageUse } from "@gemeinde/contracts/images";
import {
  canManage,
  type NewsletterActor,
  type NewsletterGroup,
} from "./capabilities.js";
import {
  done,
  managedNewsletter,
  type NewsletterTransaction,
} from "./newsletters.js";

type Loads = Pick<NewsletterTransaction, "loadNewsletter">;
export type StoredIssue = Pick<NewsletterIssue, "id" | "state" | "revision"> & {
  newsletterId: string;
};
/** Reads and writes of one transaction. */
export interface IssueTransaction extends Loads {
  loadIssue(id: string): Promise<StoredIssue | null>;
  /** Those of the images that lie in the folder of the group. */
  imagesOf(groupId: string, imageIds: string[]): Promise<string[]>;
  createIssue(
    newsletterId: string,
    input: NewsletterIssueInput,
    imageIds: string[],
  ): Promise<{ id: string }>;
  updateIssue(
    id: string,
    input: NewsletterIssueInput,
    imageIds: string[],
  ): Promise<void>;
  /** Whether mails of the issue still wait for their delivery. */
  hasWaitingMails(id: string): Promise<boolean>;
  removeIssue(id: string): Promise<void>;
  hasSubscribers(newsletterId: string): Promise<boolean>;
  /** Marks the issue as on its way and queues the first mails. */
  startSending(id: string): Promise<void>;
  addressOf(personId: string): Promise<string | null>;
  queueTest(issueId: string, to: string, personId: string): Promise<void>;
}
interface IssueWrites {
  inTransaction<T>(work: (tx: IssueTransaction) => Promise<T>): Promise<T>;
}

/** Loads an issue of a newsletter that the actor manages. */
async function managedIssue(
  actor: NewsletterActor,
  id: string,
  tx: IssueTransaction,
) {
  const issue = requireFound(await tx.loadIssue(id));
  const newsletter = await managedNewsletter(actor, issue.newsletterId, tx);
  return { issue, newsletter };
}
function assertDraft({ state }: StoredIssue) {
  if (state !== "DRAFT")
    throw UseCaseError.conflict("Diese Ausgabe wurde schon verschickt.");
}
function assertRunning({ archivedAt }: { archivedAt: Date | null }) {
  if (archivedAt)
    throw UseCaseError.conflict("Dieser Newsletter wurde beendet.");
}

async function checkImages(
  group: { id: string } | null,
  { text }: NewsletterIssueInput,
  tx: IssueTransaction,
) {
  const imageIds = richTextImages(text);
  const known = group ? await tx.imagesOf(group.id, imageIds) : [];
  if (imageIds.some((id) => !known.includes(id)))
    throw UseCaseError.invalid(
      "Die Bilder müssen aus dem Bilderordner der Gruppe stammen.",
    );
  return imageIds;
}

export function createIssue(
  actor: NewsletterActor,
  command: NewsletterIssuesCreateCommand,
  port: IssueWrites,
) {
  const { newsletterId, input } = parseInput(
    newsletterIssuesCreateCommand,
    command,
  );
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const newsletter = await managedNewsletter(actor, newsletterId, tx);
    assertRunning(newsletter);
    const imageIds = await checkImages(newsletter.group, input, tx);
    return tx.createIssue(newsletterId, input, imageIds);
  });
}

export function updateIssue(
  actor: NewsletterActor,
  command: NewsletterIssuesUpdateCommand,
  port: IssueWrites,
) {
  const { issueId, input } = parseInput(newsletterIssuesUpdateCommand, command);
  const { revision, ...values } = input;
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { issue, newsletter } = await managedIssue(actor, issueId, tx);
    assertDraft(issue);
    assertRevision(issue.revision, revision);
    const imageIds = await checkImages(newsletter.group, values, tx);
    await tx.updateIssue(issueId, values, imageIds);
    return done;
  });
}

export function deleteIssue(
  actor: NewsletterActor,
  command: NewsletterIssuesDeleteCommand,
  port: IssueWrites,
) {
  const { issueId } = parseInput(newsletterIssuesDeleteCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { issue } = await managedIssue(actor, issueId, tx);
    if (issue.state === "SENDING" || (await tx.hasWaitingMails(issueId)))
      throw UseCaseError.conflict("Diese Ausgabe wird gerade verschickt.");
    await tx.removeIssue(issueId);
    return done;
  });
}

export function sendTest(
  actor: NewsletterActor,
  command: NewsletterIssuesTestCommand,
  port: IssueWrites,
) {
  const { issueId } = parseInput(newsletterIssuesTestCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await managedIssue(actor, issueId, tx);
    const address = await tx.addressOf(actor.personId);
    if (!address)
      throw UseCaseError.invalid("In deinem Profil fehlt eine E-Mail-Adresse.");
    await tx.queueTest(issueId, address, actor.personId);
    return done;
  });
}

export function sendIssue(
  actor: NewsletterActor,
  command: NewsletterIssuesSendCommand,
  port: IssueWrites,
) {
  const { issueId, input } = parseInput(newsletterIssuesSendCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { issue, newsletter } = await managedIssue(actor, issueId, tx);
    assertDraft(issue);
    assertRunning(newsletter);
    assertRevision(issue.revision, input.revision);
    if (!(await tx.hasSubscribers(newsletter.id)))
      throw UseCaseError.invalid("Diesen Newsletter hat noch niemand.");
    await tx.startSending(issueId);
    return done;
  });
}

const issuesPerPage = 20;

export async function listIssues(
  actor: NewsletterActor,
  { newsletterId, filter }: NewsletterIssuesListQuery,
  port: Loads & {
    listIssues(
      newsletterId: string,
      window: { offset: number; limit: number },
    ): Promise<NewsletterIssueList["issues"]>;
  },
): Promise<NewsletterIssueList> {
  await managedNewsletter(actor, newsletterId, port);
  const offset = (filter.page - 1) * issuesPerPage;
  const rows = await port.listIssues(
    newsletterId,
    pageWindow(offset, issuesPerPage),
  );
  const { items: issues, hasMore } = slicePage(rows, issuesPerPage);
  return { issues, hasMore };
}

export async function getIssue(
  actor: NewsletterActor,
  { issueId }: NewsletterIssuesGetQuery,
  port: Loads & {
    readIssue(
      id: string,
    ): Promise<{ newsletterId: string; issue: NewsletterIssue } | null>;
  },
) {
  const { newsletterId, issue } = requireFound(await port.readIssue(issueId));
  await managedNewsletter(actor, newsletterId, port);
  return issue;
}

/**
 * The issues with an image, for whoever wants to delete it. Those of
 * newsletters that the actor does not manage come without their subject.
 */
export function newsletterImageUses(
  actor: NewsletterActor,
  issues: { id: string; subject: string; newsletterId: string }[],
  newsletters: { id: string; group: NewsletterGroup | null }[],
): ImageUse[] {
  const managed = new Set(
    newsletters
      .filter(({ group }) => canManage(actor, group))
      .map(({ id }) => id),
  );
  return issues.map(({ id, subject, newsletterId }) => {
    const locked = !managed.has(newsletterId);
    return {
      kind: "newsletter",
      id,
      title: locked ? "Newsletter" : subject,
      locked,
    };
  });
}

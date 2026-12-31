import { isRunningParishGroup } from "@gemeinde/contracts/groups";
import {
  newslettersArchiveCommand,
  newslettersCreateCommand,
  newslettersRemoveAddressCommand,
  newslettersUpdateCommand,
  type NewsletterInput,
  type NewsletterList,
  type NewslettersArchiveCommand,
  type NewslettersCreateCommand,
  type NewslettersRemoveAddressCommand,
  type NewslettersUpdateCommand,
} from "@gemeinde/contracts/newsletters";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  canManage,
  type NewsletterActor,
  type NewsletterGroup,
} from "./capabilities.js";

export type StoredNewsletter = {
  id: string;
  name: string;
  revision: number;
  archivedAt: Date | null;
  group: NewsletterGroup | null;
};
/** Reads and writes of one transaction. */
export interface NewsletterTransaction {
  loadGroup(id: string): Promise<NewsletterGroup | null>;
  loadNewsletter(id: string): Promise<StoredNewsletter | null>;
  hasIssues(id: string): Promise<boolean>;
  create(input: NewsletterInput): Promise<{ id: string }>;
  /** Raises the revision, as archiving does. */
  update(id: string, input: NewsletterInput): Promise<void>;
  setArchived(id: string, archived: boolean): Promise<void>;
  removeAddress(id: string, email: string): Promise<void>;
}
interface NewsletterWrites {
  inTransaction<T>(work: (tx: NewsletterTransaction) => Promise<T>): Promise<T>;
}

export const done = { ok: true } as const;

/** Loads a newsletter to manage; others learn nothing of it. */
export async function managedNewsletter(
  actor: NewsletterActor,
  id: string,
  tx: Pick<NewsletterTransaction, "loadNewsletter">,
) {
  const newsletter = requireFound(await tx.loadNewsletter(id));
  if (!canManage(actor, newsletter.group)) throw UseCaseError.notFound();
  return newsletter;
}

async function checkGroup(
  actor: NewsletterActor,
  groupId: string | null,
  tx: NewsletterTransaction,
) {
  const group = groupId ? requireFound(await tx.loadGroup(groupId)) : null;
  if (group && !canManage(actor, group)) throw UseCaseError.notFound();
  requireAllowed(canManage(actor, group));
  if (group && !isRunningParishGroup(group))
    throw UseCaseError.invalid(
      "Für diese Gruppe lässt sich kein Newsletter anlegen.",
    );
}

export function createNewsletter(
  actor: NewsletterActor,
  command: NewslettersCreateCommand,
  port: NewsletterWrites,
) {
  const { input } = parseInput(newslettersCreateCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await checkGroup(actor, input.groupId, tx);
    return tx.create(input);
  });
}

export function updateNewsletter(
  actor: NewsletterActor,
  command: NewslettersUpdateCommand,
  port: NewsletterWrites,
) {
  const { newsletterId, input } = parseInput(newslettersUpdateCommand, command);
  const { revision, ...values } = input;
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const newsletter = await managedNewsletter(actor, newsletterId, tx);
    assertRevision(newsletter.revision, revision);
    if (values.groupId !== (newsletter.group?.id ?? null)) {
      await checkGroup(actor, values.groupId, tx);
      if (await tx.hasIssues(newsletterId))
        throw UseCaseError.invalid(
          "Die Gruppe lässt sich nur ändern, solange es keine Ausgaben gibt.",
        );
    }
    await tx.update(newsletterId, values);
    return done;
  });
}

export function archiveNewsletter(
  actor: NewsletterActor,
  command: NewslettersArchiveCommand,
  port: NewsletterWrites,
) {
  const { newsletterId, input } = parseInput(
    newslettersArchiveCommand,
    command,
  );
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const newsletter = await managedNewsletter(actor, newsletterId, tx);
    assertRevision(newsletter.revision, input.revision);
    await tx.setArchived(newsletterId, input.archived);
    return done;
  });
}

export function removeAddress(
  actor: NewsletterActor,
  command: NewslettersRemoveAddressCommand,
  port: NewsletterWrites,
) {
  const { newsletterId, input } = parseInput(
    newslettersRemoveAddressCommand,
    command,
  );
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await managedNewsletter(actor, newsletterId, tx);
    await tx.removeAddress(newsletterId, input.email);
    return done;
  });
}

type ListedNewsletter = Omit<
  NewsletterList["newsletters"][number],
  "group" | "groupId"
> & { group: NewsletterGroup | null };

export async function listNewsletters(
  actor: NewsletterActor,
  port: {
    listNewsletters(): Promise<ListedNewsletter[]>;
    listGroups(): Promise<NewsletterGroup[]>;
  },
): Promise<NewsletterList> {
  const label = ({ id, name }: NewsletterGroup) => ({ id, name });
  const groups = (await port.listGroups()).filter(
    (group) => isRunningParishGroup(group) && canManage(actor, group),
  );
  const newsletters = (await port.listNewsletters())
    .filter(({ group }) => canManage(actor, group))
    .map(({ group, ...newsletter }) => ({
      ...newsletter,
      groupId: group?.id ?? null,
      group: group && label(group),
    }));
  const parish = canManage(actor, null);
  requireAllowed(parish || groups.length + newsletters.length > 0);
  return { newsletters, groups: groups.map(label), parish };
}

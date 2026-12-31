import {
  createRoutineFollowUpCommand,
  followUpsCompleteCommand,
  followUpsCreateCommand,
  followUpsDeleteCommand,
  followUpsPostponeCommand,
  followUpsUpdateCommand,
  transferFollowUpsCommand,
  type CreateRoutineFollowUpCommand,
  type FollowUpInput,
  type FollowUpsCompleteCommand,
  type FollowUpsCreateCommand,
  type FollowUpsDeleteCommand,
  type FollowUpsPostponeCommand,
  type FollowUpsUpdateCommand,
  type FollowUpSource,
  type TransferFollowUpsCommand,
} from "@gemeinde/contracts/followups";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  requirePermission,
  UseCaseError,
  type Clock,
} from "@gemeinde/foundation";
import {
  followUpRights,
  manageFollowUps,
  type FollowUpActor,
  type FollowUpTarget,
} from "./capabilities.js";

export type StoredFollowUp = {
  id: string;
  revision: number;
  notices: number;
  source: FollowUpSource;
  dueOn: string;
  completedAt: Date | null;
  responsibleId: string | null;
  target: FollowUpTarget;
};
export type FollowUpChange = Partial<
  FollowUpInput & {
    completedAt: Date;
    result: string;
    /** Null lets the reminder come again. */
    remindedAt: Date | null;
    notices: number;
  }
>;
type Announced = Pick<StoredFollowUp, "id" | "responsibleId" | "target">;
/** Tells the responsible person, or everybody who manages it without one. */
export interface Announcements {
  announce(
    followUp: Announced,
    version: number,
    /** Who caused it and knows already. */
    exceptId?: string,
  ): Promise<void>;
}
/** Reads and writes of one transaction. */
export interface FollowUpTransaction extends Announcements {
  load(id: string): Promise<StoredFollowUp | null>;
  loadPerson(
    id: string,
  ): Promise<{ archived: boolean; target: FollowUpTarget } | null>;
  /** Whether the actor sees the person and they have an account. */
  isAssignable(personId: string): Promise<boolean>;
  create(
    input: FollowUpInput & { personId: string },
  ): Promise<{ id: string; notices: number }>;
  /** Changes the follow-up and raises its revision. */
  change(id: string, change: FollowUpChange): Promise<void>;
  remove(id: string): Promise<void>;
}
export interface FollowUpWrites extends Clock {
  today(): string;
  inTransaction<T>(work: (tx: FollowUpTransaction) => Promise<T>): Promise<T>;
}

export const done = { ok: true } as const;

/** The responsible person must be able to open the follow-up. */
async function assertAssignable(
  tx: Pick<FollowUpTransaction, "isAssignable">,
  actor: FollowUpActor,
  personId: string | null,
) {
  if (!personId || personId === actor.personId) return;
  if (!(await tx.isAssignable(personId)))
    throw UseCaseError.invalid(
      "Zuständig kann nur sein, wer ein Konto hat und für dich sichtbar ist.",
    );
}

/** Loads a follow-up; people without access learn nothing of it. */
async function reachable(
  actor: FollowUpActor,
  id: string,
  tx: Pick<FollowUpTransaction, "load">,
) {
  const followUp = requireFound(await tx.load(id));
  const rights = followUpRights(actor, followUp);
  if (!rights.read) throw UseCaseError.notFound();
  return { followUp, rights };
}
async function openFollowUp(
  actor: FollowUpActor,
  { id, revision }: { id: string; revision: number },
  tx: Pick<FollowUpTransaction, "load">,
) {
  const { followUp, rights } = await reachable(actor, id, tx);
  requireAllowed(rights.edit);
  assertRevision(followUp.revision, revision);
  if (followUp.completedAt)
    throw UseCaseError.conflict("Diese Aufgabe ist schon erledigt.");
  return { followUp, rights };
}

export function createFollowUp(
  actor: FollowUpActor,
  command: FollowUpsCreateCommand,
  port: FollowUpWrites,
) {
  const { input } = parseInput(followUpsCreateCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const person = requireFound(await tx.loadPerson(input.personId));
    if (!actor.allows("person.read", person.target))
      throw UseCaseError.notFound();
    requirePermission(actor, manageFollowUps, person.target);
    if (person.archived)
      throw UseCaseError.invalid("Diese Person ist archiviert.");
    await assertAssignable(tx, actor, input.responsibleId);
    const { id, notices } = await tx.create(input);
    const { responsibleId } = input;
    await tx.announce(
      { id, responsibleId, target: person.target },
      notices,
      actor.personId,
    );
    return { id };
  });
}

export function updateFollowUp(
  actor: FollowUpActor,
  command: FollowUpsUpdateCommand,
  port: FollowUpWrites,
) {
  const {
    followUpId: id,
    input: { revision, ...input },
  } = parseInput(followUpsUpdateCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { followUp, rights } = await openFollowUp(
      actor,
      { id, revision },
      tx,
    );
    const { responsibleId } = input;
    const handedOver = responsibleId !== followUp.responsibleId;
    if (handedOver) {
      requireAllowed(rights.manage);
      await assertAssignable(tx, actor, responsibleId);
    }
    const notices = followUp.notices + (handedOver ? 1 : 0);
    await tx.change(id, {
      ...input,
      notices,
      ...(input.dueOn !== followUp.dueOn && { remindedAt: null }),
    });
    if (handedOver)
      await tx.announce(
        { ...followUp, responsibleId },
        notices,
        actor.personId,
      );
    return done;
  });
}

export function completeFollowUp(
  actor: FollowUpActor,
  command: FollowUpsCompleteCommand,
  port: FollowUpWrites,
) {
  const {
    followUpId: id,
    input: { revision, result },
  } = parseInput(followUpsCompleteCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await openFollowUp(actor, { id, revision }, tx);
    await tx.change(id, { completedAt: port.now(), result });
    return done;
  });
}

export function postponeFollowUp(
  actor: FollowUpActor,
  command: FollowUpsPostponeCommand,
  port: FollowUpWrites,
) {
  const {
    followUpId: id,
    input: { revision, dueOn },
  } = parseInput(followUpsPostponeCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await openFollowUp(actor, { id, revision }, tx);
    if (dueOn < port.today())
      throw UseCaseError.invalid("Wähle heute oder einen späteren Tag.");
    await tx.change(id, { dueOn, remindedAt: null });
    return done;
  });
}

export function deleteFollowUp(
  actor: FollowUpActor,
  command: FollowUpsDeleteCommand,
  port: FollowUpWrites,
) {
  const { followUpId } = parseInput(followUpsDeleteCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { rights } = await reachable(actor, followUpId, tx);
    requireAllowed(rights.manage);
    await tx.remove(followUpId);
    return done;
  });
}

/** Reminds once of every open follow-up that is due. */
export async function remindOfFollowUps(
  port: Clock & {
    today(): string;
    /** Open ones due by then without a reminder. */
    due(day: string): Promise<string[]>;
    inTransaction<T>(
      work: (
        tx: Pick<FollowUpTransaction, "load" | "change"> & Announcements,
      ) => Promise<T>,
    ): Promise<T>;
  },
) {
  const today = port.today();
  for (const id of await port.due(today))
    await port.inTransaction(async (tx) => {
      const followUp = await tx.load(id);
      if (!followUp || followUp.completedAt || followUp.dueOn > today) return;
      const notices = followUp.notices + 1;
      await tx.change(id, { notices, remindedAt: port.now() });
      await tx.announce(followUp, notices);
    });
}

/** Creates the follow-up of a routine and tells whoever takes care of it. */
export async function createRoutineFollowUp(
  command: CreateRoutineFollowUpCommand,
  tx: Announcements &
    Pick<FollowUpTransaction, "loadPerson"> & {
      hasAccount(personId: string): Promise<boolean>;
      create(
        input: CreateRoutineFollowUpCommand["input"],
      ): Promise<{ id: string; notices: number }>;
    },
) {
  const { input } = parseInput(createRoutineFollowUpCommand, command);
  const { target } = requireFound(await tx.loadPerson(input.personId));
  const responsibleId =
    input.responsibleId && (await tx.hasAccount(input.responsibleId))
      ? input.responsibleId
      : null;
  const { id, notices } = await tx.create({ ...input, responsibleId });
  await tx.announce({ id, responsibleId, target }, notices);
}

/** Part of merging people: everything moves to the remaining person. */
export async function transferFollowUps(
  command: TransferFollowUpsCommand,
  tx: { move(fromPersonId: string, toPersonId: string): Promise<void> },
) {
  const { fromPersonId, toPersonId } = parseInput(
    transferFollowUpsCommand,
    command,
  );
  await tx.move(fromPersonId, toPersonId);
}

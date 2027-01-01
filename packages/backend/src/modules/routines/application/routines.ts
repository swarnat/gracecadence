import {
  routinesArchiveCommand,
  routinesCreateCommand,
  routinesListPreviewPeopleQuery,
  routinesPreviewQuery,
  routinesUpdateCommand,
  type RoutineInput,
  type RoutinePreview,
  type RoutinesArchiveCommand,
  type RoutinesCreateCommand,
  type RoutinesListPreviewPeopleQuery,
  type RoutinesPreviewQuery,
  type RoutinesUpdateCommand,
} from "@gemeinde/contracts/routines";
import type { PersonLabel } from "@gemeinde/contracts/people";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireFound,
  UseCaseError,
  type Clock,
} from "@gemeinde/foundation";
import {
  planFollowUp,
  routineFields,
  type RoutinePerson,
  type RoutineTemplate,
} from "../domain/plan.js";
import {
  assertManages,
  assertManagesIn,
  type RoutineActor,
  type RoutineGroup,
} from "./capabilities.js";

export type StoredRoutine = RoutineInput & {
  id: string;
  revision: number;
  archivedAt: Date | null;
};
export interface RoutineReads {
  loadRoutine(id: string): Promise<StoredRoutine | null>;
  loadGroup(id: string): Promise<RoutineGroup | null>;
}
export interface RoutineTransaction extends RoutineReads {
  statusExists(id: string): Promise<boolean>;
  /** Whether the template exists and is not archived. */
  templateExists(id: string): Promise<boolean>;
  /** Whether the actor sees the person and they have an account. */
  isAssignable(personId: string): Promise<boolean>;
  create(input: RoutineInput): Promise<{ id: string }>;
  update(id: string, input: RoutineInput): Promise<void>;
  setArchivedAt(id: string, at: Date | null): Promise<void>;
}
export interface RoutineWrites extends Clock {
  inTransaction<T>(work: (tx: RoutineTransaction) => Promise<T>): Promise<T>;
}

const done = { ok: true } as const;

/** Rejects what a routine cannot refer to; what it had before may stay. */
async function verifyReferences(
  { trigger, templateId, followUp }: RoutineInput,
  tx: RoutineTransaction,
  previous?: RoutineInput,
) {
  if (trigger.kind === "PERSON_STATUS") {
    const known =
      previous?.trigger.kind === "PERSON_STATUS"
        ? [previous.trigger.from, previous.trigger.to]
        : [];
    for (const id of [trigger.from, trigger.to])
      if (id && !known.includes(id) && !(await tx.statusExists(id)))
        throw UseCaseError.invalid("Diesen Personenstatus gibt es nicht mehr.");
  }
  if (
    templateId &&
    templateId !== previous?.templateId &&
    !(await tx.templateExists(templateId))
  )
    throw UseCaseError.invalid("Diese Vorlage gibt es nicht mehr.");
  const responsibleId = followUp?.responsibleId;
  if (
    responsibleId &&
    responsibleId !== previous?.followUp?.responsibleId &&
    !(await tx.isAssignable(responsibleId))
  )
    throw UseCaseError.invalid(
      "Zuständig kann nur sein, wer ein Konto hat und für dich sichtbar ist.",
    );
}

export function createRoutine(
  actor: RoutineActor,
  command: RoutinesCreateCommand,
  port: RoutineWrites,
) {
  const { input } = parseInput(routinesCreateCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    await assertManages(actor, input.trigger, tx);
    await verifyReferences(input, tx);
    const { id } = await tx.create(input);
    return { id };
  });
}

export function updateRoutine(
  actor: RoutineActor,
  command: RoutinesUpdateCommand,
  port: RoutineWrites,
) {
  const {
    routineId,
    input: { revision, ...input },
  } = parseInput(routinesUpdateCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const previous = requireFound(await tx.loadRoutine(routineId));
    await assertManages(actor, previous.trigger, tx);
    await assertManages(actor, input.trigger, tx);
    assertRevision(previous.revision, revision);
    await verifyReferences(input, tx, previous);
    await tx.update(routineId, input);
    return done;
  });
}

export function archiveRoutine(
  actor: RoutineActor,
  command: RoutinesArchiveCommand,
  port: RoutineWrites,
) {
  const {
    routineId,
    input: { archived },
  } = parseInput(routinesArchiveCommand, command);
  assertWritable(actor);
  return port.inTransaction(async (tx) => {
    const { trigger, archivedAt } = requireFound(
      await tx.loadRoutine(routineId),
    );
    await assertManages(actor, trigger, tx);
    if (Boolean(archivedAt) !== archived)
      await tx.setArchivedAt(routineId, archived ? port.now() : null);
    return done;
  });
}

/** Renders a template; reports the placeholders that stay empty. */
export type RenderTemplate = (
  template: RoutineTemplate,
  fields: Record<string, string | null>,
) => RoutineTemplate & { missing: string[] };

/** The people for whom the actor can preview a routine. */
export async function listPreviewPeople(
  actor: RoutineActor,
  query: RoutinesListPreviewPeopleQuery,
  port: Pick<RoutineReads, "loadGroup"> & {
    /** Visible people; with a group only those who were in it. */
    people(groupId: string | null): Promise<PersonLabel[]>;
  },
) {
  const { groupId } = parseInput(routinesListPreviewPeopleQuery, query);
  await assertManagesIn(actor, groupId, port);
  return port.people(groupId);
}

/** Shows with the rules of a real run what a routine does for a person. */
export async function previewRoutine(
  actor: RoutineActor,
  query: RoutinesPreviewQuery,
  port: Pick<RoutineReads, "loadGroup"> & {
    today(): string;
    /** A visible person; with a group only somebody who was in it. */
    findPerson(
      personId: string,
      groupId: string | null,
    ): Promise<RoutinePerson | null>;
    /** Whether the actor may see the mail address of the person. */
    seesAddress(personId: string): Promise<boolean>;
    loadTemplate(id: string): Promise<RoutineTemplate | null>;
    label(personId: string): Promise<PersonLabel | null>;
    render: RenderTemplate;
  },
): Promise<RoutinePreview> {
  const {
    input: { routine, personId },
  } = parseInput(routinesPreviewQuery, query);
  const { trigger, templateId } = routine;
  const group = await assertManages(actor, trigger, port);
  const person = requireFound(
    await port.findPerson(
      personId,
      trigger.kind === "MEMBERSHIP" ? trigger.groupId : null,
    ),
  );
  const template = templateId
    ? requireFound(await port.loadTemplate(templateId))
    : null;
  const task = planFollowUp(routine.followUp, port.today());
  const { id, firstName, lastName } = person;
  const seesAddress = await port.seesAddress(id);
  const shown = seesAddress ? person : { ...person, email: null };
  return {
    mail: template && {
      recipient: { id, firstName, lastName },
      hasAddress: seesAddress ? !!person.email : null,
      ...port.render(template, routineFields(shown, group)),
    },
    followUp: task && {
      title: task.title,
      note: task.note,
      dueOn: task.dueOn,
      responsible: task.responsibleId
        ? await port.label(task.responsibleId)
        : null,
    },
  };
}

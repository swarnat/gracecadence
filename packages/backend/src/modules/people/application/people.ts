import {
  personCommand,
  personFields,
  relationshipCommand,
  sendInvitationCommand,
  type GetInvitationQuery,
  type Invitation,
  type PersonCommand,
  type PersonField,
  type PersonInput,
  type PersonPatch,
  type RelationshipCommand,
  type SendInvitationCommand,
} from "@gemeinde/contracts/people";
import {
  assertWritable,
  parseInput,
  requireFound,
  requirePermission,
  UseCaseError,
} from "@gemeinde/foundation";
import { relationshipKey } from "../domain/relationship.js";

export type PersonScope = { campusId?: string | null; groupIds?: string[] };
type Permission =
  | "person.read"
  | "person.edit"
  | "person.archive"
  | "person.delete"
  | "person.disclose"
  | "person.invite"
  | "person.import"
  | "person.merge"
  | "group.read"
  | "mail.send"
  | "person.export"
  | "access.manage";
const personEdit: Permission = "person.edit";
export type Actor = {
  simulation: boolean;
  allows(permission: Permission, scope?: PersonScope, level?: number): boolean;
};
export type PersonState = {
  id: string;
  firstName: string;
  lastName: string;
  campusId: string | null;
  statusId: string | null;
  groupIds: string[];
  email: string | null;
  archivedAt: Date | null;
  mergedIntoId: string | null;
};
interface PersonLookup {
  loadPerson(id: string): Promise<PersonState | null>;
}
export interface IdentityLookup extends PersonLookup {
  hasUserMembership(id: string): Promise<boolean>;
}
type Port<Tx> = {
  now(): Date;
  inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
};

export interface PersonTransaction<View> extends IdentityLookup {
  campusExists(id: string): Promise<boolean>;
  statusExists(id: string): Promise<boolean>;
  create(data: PersonInput): Promise<View>;
  update(id: string, data: PersonPatch): Promise<View>;
  setArchivedAt(id: string, date: Date | null): Promise<void>;
  /** Tells other modules that the status of a person changes. */
  announceStatus(
    id: string,
    change: { from: string | null; to: string | null },
    now: Date,
  ): Promise<void>;
  revokeInvitations(id: string): Promise<void>;
  revokeAccess(id: string, date: Date): Promise<void>;
  releasePositions(
    id: string,
    positions: "requested" | "active",
  ): Promise<void>;
  /** Gives free places in the person's offers to waiting registrations. */
  assignPlaces(id: string): Promise<void>;
}

export interface RelationshipTransaction extends PersonLookup {
  save(data: ReturnType<typeof relationshipKey>): Promise<{ id: string }>;
  find(
    relationshipId: string,
    personId: string,
  ): Promise<{ sourceId: string; targetId: string } | null>;
  archive(id: string, now: Date): Promise<void>;
}

interface InvitationRepository<View> extends IdentityLookup {
  invitation(id: string): Promise<View | null>;
}
interface InvitationTransaction extends IdentityLookup {
  send(invitation: {
    personId: string;
    confirmedEmail?: string;
    canManageAccess: boolean;
  }): Promise<void>;
}

export async function find<Person extends PersonState>(
  tx: { loadPerson(id: string): Promise<Person | null> },
  actor: Actor,
  id: string,
  permission: Permission = "person.read",
) {
  const person = requireFound(await tx.loadPerson(id));
  if (
    person.archivedAt &&
    !actor.allows("person.archive") &&
    !actor.allows("person.delete") &&
    !actor.allows("person.disclose")
  )
    throw UseCaseError.notFound();
  requirePermission(actor, permission, person);
  return person;
}
export async function assertIdentityManagement(
  tx: IdentityLookup,
  actor: Actor,
  id: string,
) {
  if (!actor.allows("access.manage") && (await tx.hasUserMembership(id)))
    throw UseCaseError.forbidden(
      "Bei Mitgliedern von Benutzergruppen brauchst du dafür das Recht „Rollen und Rechte verwalten“.",
    );
}
function requiredLevel(data: PersonPatch) {
  return Math.max(
    1,
    ...Object.keys(data).map((field) =>
      Object.hasOwn(personFields, field)
        ? personFields[field as PersonField]
        : 1,
    ),
  );
}
async function verifyReferences<View>(
  tx: PersonTransaction<View>,
  data: PersonPatch,
) {
  if (
    (data.campusId && !(await tx.campusExists(data.campusId))) ||
    (data.statusId && !(await tx.statusExists(data.statusId)))
  )
    throw UseCaseError.notFound();
}

export async function createPersonRecord<View>(
  tx: PersonTransaction<View>,
  actor: Actor,
  input: PersonInput,
) {
  requirePermission(
    actor,
    personEdit,
    { campusId: input.campusId },
    requiredLevel(input),
  );
  await verifyReferences(tx, input);
  return tx.create(input);
}

async function setArchived<View>(
  tx: PersonTransaction<View>,
  actor: Actor,
  {
    personId,
    archived,
    now,
  }: { personId: string; archived: boolean; now: Date },
) {
  requirePermission(actor, "person.archive");
  const person = await find(tx, actor, personId);
  await assertIdentityManagement(tx, actor, personId);
  if (person.mergedIntoId && !archived)
    throw UseCaseError.conflict(
      "Zusammengeführte Datensätze können nicht einzeln reaktiviert werden.",
    );
  if (Boolean(person.archivedAt) === archived) return { archived };
  await tx.setArchivedAt(personId, archived ? now : null);
  if (archived) {
    await tx.revokeAccess(personId, now);
    await tx.releasePositions(personId, "active");
  }
  // Archived people take no place, neither as members nor while they wait.
  await tx.assignPlaces(personId);
  return { archived };
}

export async function changePerson<View>(
  command: PersonCommand,
  actor: Actor,
  port: Port<PersonTransaction<View>>,
) {
  assertWritable(actor);
  const request = parseInput(personCommand, command);
  return port.inTransaction(async (tx) => {
    if (request.name === "people.create.v1")
      return createPersonRecord(tx, actor, request.input);
    const { personId } = request;
    if (
      request.name === "people.archive.v1" ||
      request.name === "people.restore.v1"
    )
      return setArchived(tx, actor, {
        personId,
        archived: request.name === "people.archive.v1",
        now: port.now(),
      });
    const { input } = request;
    const previous = await find(tx, actor, personId, personEdit);
    if (previous.archivedAt)
      throw UseCaseError.conflict("Die Person ist archiviert.");
    const level = requiredLevel(input);
    requirePermission(
      actor,
      personEdit,
      {
        campusId:
          input.campusId === undefined ? previous.campusId : input.campusId,
        groupIds: previous.groupIds,
      },
      level,
    );
    requirePermission(actor, personEdit, previous, level);
    if (input.campusId !== undefined && input.campusId !== previous.campusId) {
      requirePermission(
        actor,
        personEdit,
        { campusId: previous.campusId },
        personFields.campusId,
      );
      requirePermission(
        actor,
        personEdit,
        { campusId: input.campusId },
        personFields.campusId,
      );
    }
    if (input.email !== undefined && input.email !== previous.email) {
      await assertIdentityManagement(tx, actor, personId);
      await tx.revokeInvitations(personId);
      await tx.releasePositions(personId, "requested");
    }
    await verifyReferences(tx, input);
    const view = await tx.update(personId, input);
    const { statusId } = input;
    if (statusId !== undefined && statusId !== previous.statusId)
      await tx.announceStatus(
        personId,
        { from: previous.statusId, to: statusId },
        port.now(),
      );
    return view;
  });
}

export async function changeRelationship(
  command: RelationshipCommand,
  actor: Actor,
  port: Port<RelationshipTransaction>,
) {
  assertWritable(actor);
  const request = parseInput(relationshipCommand, command);
  return port.inTransaction(async (tx) => {
    const person = await find(tx, actor, request.personId, personEdit);
    if (request.name === "people.add-relationship.v1") {
      const related = await find(tx, actor, request.input.targetId);
      requirePermission(actor, personEdit, person, 2);
      requirePermission(actor, personEdit, related, 2);
      const relation = await tx.save(
        relationshipKey(person, related, request.input.kind),
      );
      const { id, firstName, lastName } = related;
      return {
        id: relation.id,
        kind: request.input.kind,
        person: { id, firstName, lastName },
      };
    }
    requirePermission(actor, personEdit, person, 2);
    const link = requireFound(await tx.find(request.relationshipId, person.id));
    const related = await find(
      tx,
      actor,
      link.sourceId === person.id ? link.targetId : link.sourceId,
    );
    requirePermission(actor, personEdit, related, 2);
    await tx.archive(request.relationshipId, port.now());
    return { ok: true } as const;
  });
}

async function verifyInvitationAccess(
  tx: IdentityLookup,
  actor: Actor,
  id: string,
) {
  const person = await find(tx, actor, id, "person.invite");
  requirePermission(actor, "person.read", person, 3);
  await assertIdentityManagement(tx, actor, id);
}

export async function sendInvitation<View>(
  command: SendInvitationCommand,
  actor: Actor,
  port: Port<InvitationTransaction> & {
    invitation(id: string): Promise<View | null>;
  },
) {
  assertWritable(actor);
  const { personId, input } = parseInput(sendInvitationCommand, command);
  await port.inTransaction(async (tx) => {
    await verifyInvitationAccess(tx, actor, personId);
    await tx.send({
      personId,
      confirmedEmail: input.email,
      canManageAccess: actor.allows("access.manage"),
    });
  });
  return port.invitation(personId);
}

export async function getInvitation<View = Invitation>(
  query: GetInvitationQuery,
  actor: Actor,
  port: InvitationRepository<View>,
) {
  await verifyInvitationAccess(port, actor, query.personId);
  return port.invitation(query.personId);
}

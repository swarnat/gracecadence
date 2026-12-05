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
import { UseCaseError } from "@gemeinde/foundation";
import { relationshipKey } from "../domain/relationship.js";

export type PersonScope = { campusId?: string | null; groupIds?: string[] };
type Permission =
  | "person.read"
  | "person.edit"
  | "person.archive"
  | "person.invite"
  | "person.import"
  | "person.merge"
  | "group.read"
  | "mail.send"
  | "person.export"
  | "access.manage";
export type Actor = {
  simulation: boolean;
  allows(permission: Permission, scope?: PersonScope, level?: number): boolean;
};
export type PersonState = {
  id: string;
  firstName: string;
  lastName: string;
  campusId: string | null;
  groupIds: string[];
  email: string | null;
  archivedAt: Date | null;
  mergedIntoId: string | null;
};
interface PersonLookup {
  loadPerson(id: string): Promise<PersonState | null>;
}
interface IdentityLookup extends PersonLookup {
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
  revokeInvitations(id: string): Promise<void>;
  revokeAccess(id: string, date: Date): Promise<void>;
  releasePositions(
    id: string,
    positions: "requested" | "active",
  ): Promise<void>;
}

export interface RelationshipTransaction extends PersonLookup {
  save(data: ReturnType<typeof relationshipKey>): Promise<{ id: string }>;
  find(
    relationshipId: string,
    personId: string,
  ): Promise<{ sourceId: string; targetId: string } | null>;
  archive(id: string, now: Date): Promise<void>;
}

export interface InvitationRepository<View> extends IdentityLookup {
  invitation(id: string): Promise<View | null>;
}
export interface InvitationTransaction extends IdentityLookup {
  send(id: string, canManageAccess: boolean): Promise<void>;
}

function requireEntry<T>(entry: T | null): T {
  if (entry === null)
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  return entry;
}
export function assertWrite(actor: { simulation: boolean }) {
  if (actor.simulation)
    throw new UseCaseError(
      "forbidden",
      "Die Rechte-Simulation ist schreibgeschützt.",
    );
}
export function assert(
  actor: Actor,
  permission: Permission,
  scope?: PersonScope,
  level?: number,
) {
  if (!actor.allows(permission, scope, level))
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
}
export async function find<Person extends PersonState>(
  tx: { loadPerson(id: string): Promise<Person | null> },
  actor: Actor,
  id: string,
  permission: Permission = "person.read",
) {
  const person = requireEntry(await tx.loadPerson(id));
  if (person.archivedAt && !actor.allows("person.archive"))
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
  assert(actor, permission, person);
  return person;
}
async function assertIdentityManagement(
  tx: IdentityLookup,
  actor: Actor,
  id: string,
) {
  if (!actor.allows("access.manage") && (await tx.hasUserMembership(id)))
    throw new UseCaseError(
      "forbidden",
      "Für Änderungen an dieser Identität fehlt die Rechteverwaltung.",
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
    throw new UseCaseError("not_found", "Eintrag nicht gefunden.");
}

export async function createPersonRecord<View>(
  tx: PersonTransaction<View>,
  actor: Actor,
  input: PersonInput,
) {
  assert(
    actor,
    "person.edit",
    { campusId: input.campusId },
    requiredLevel(input),
  );
  await verifyReferences(tx, input);
  return tx.create(input);
}

export async function changePerson<View>(
  command: PersonCommand,
  actor: Actor,
  port: Port<PersonTransaction<View>>,
) {
  assertWrite(actor);
  const parsed = personCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  return port.inTransaction(async (tx) => {
    if (request.name === "people.create.v1")
      return createPersonRecord(tx, actor, request.input);
    const { personId } = request;
    if (
      request.name === "people.archive.v1" ||
      request.name === "people.restore.v1"
    ) {
      assert(actor, "person.archive");
      const person = await find(tx, actor, personId);
      await assertIdentityManagement(tx, actor, personId);
      const archived = request.name === "people.archive.v1";
      if (person.mergedIntoId && !archived)
        throw new UseCaseError(
          "conflict",
          "Zusammengeführte Datensätze können nicht einzeln reaktiviert werden.",
        );
      if (Boolean(person.archivedAt) === archived) return { archived };
      const now = port.now();
      await tx.setArchivedAt(personId, archived ? now : null);
      if (archived) {
        await tx.revokeAccess(personId, now);
        await tx.releasePositions(personId, "active");
      }
      return { archived };
    }

    const { input } = request;
    const previous = await find(tx, actor, personId, "person.edit");
    if (previous.archivedAt)
      throw new UseCaseError("conflict", "Die Person ist archiviert.");
    const level = requiredLevel(input);
    assert(
      actor,
      "person.edit",
      {
        campusId:
          input.campusId === undefined ? previous.campusId : input.campusId,
        groupIds: previous.groupIds,
      },
      level,
    );
    assert(actor, "person.edit", previous, level);
    if (input.campusId !== undefined && input.campusId !== previous.campusId) {
      assert(
        actor,
        "person.edit",
        { campusId: previous.campusId },
        personFields.campusId,
      );
      assert(
        actor,
        "person.edit",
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
    return tx.update(personId, input);
  });
}

export async function changeRelationship(
  command: RelationshipCommand,
  actor: Actor,
  port: Port<RelationshipTransaction>,
) {
  assertWrite(actor);
  const parsed = relationshipCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const request = parsed.data;
  return port.inTransaction(async (tx) => {
    const person = await find(tx, actor, request.personId, "person.edit");
    if (request.name === "people.add-relationship.v1") {
      const related = await find(tx, actor, request.input.targetId);
      assert(actor, "person.edit", person, 2);
      assert(actor, "person.edit", related, 2);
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
    assert(actor, "person.edit", person, 2);
    const link = requireEntry(await tx.find(request.relationshipId, person.id));
    const related = await find(
      tx,
      actor,
      link.sourceId === person.id ? link.targetId : link.sourceId,
    );
    assert(actor, "person.edit", related, 2);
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
  assert(actor, "person.read", person, 3);
  await assertIdentityManagement(tx, actor, id);
}

export async function sendInvitation<View>(
  command: SendInvitationCommand,
  actor: Actor,
  port: Port<InvitationTransaction> & {
    invitation(id: string): Promise<View | null>;
  },
) {
  assertWrite(actor);
  const parsed = sendInvitationCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { personId } = parsed.data;
  await port.inTransaction(async (tx) => {
    await verifyInvitationAccess(tx, actor, personId);
    await tx.send(personId, actor.allows("access.manage"));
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

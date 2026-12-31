import { randomUUID } from "node:crypto";
import { parse } from "csv-parse/sync";
import type {
  ImportPreviewPort,
  PersonState,
  PersonTransaction,
  PersonViewTransaction,
  RelationshipTransaction,
} from "@gemeinde/backend/people";
import type { Prisma, SavedView } from "@prisma/client";
import { hasUserMembership, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { DatabaseReadClient } from "../../database";
import type { PlaceAssignment } from "../../registrations-use-cases";
import type { PersonAssignmentChanges } from "../../service-planning-command";
import {
  loadPerson,
  membershipSelect,
  target,
  visibleLevel,
  writable,
} from "../../people-store";
import { activeMemberships, dayOf, filterPerson } from "../../primitives";
import type { RoutineEvents } from "../../routines-use-cases";

/** Longest CSV row in characters; guards the parser against runaway input. */
const maxCsvRecordSize = 20_000;
const idOnly = { id: true } as const;

export function views(
  tx: Prisma.TransactionClient,
): PersonViewTransaction<SavedView> {
  return {
    upsert: (accountId, input) =>
      tx.savedView.upsert({
        where: { accountId_name: { accountId, name: input.name } },
        create: { ...input, accountId },
        update: { ...input, archivedAt: null },
      }),
    find: (accountId, id) =>
      tx.savedView.findFirst({
        where: { id, accountId },
        select: idOnly,
      }),
    async archive(id, archivedAt) {
      await tx.savedView.update({ where: { id }, data: { archivedAt } });
    },
  };
}

export function importPreviewPort(db: DatabaseReadClient): ImportPreviewPort {
  return {
    parse(csv) {
      const [firstLine = ""] = csv.split(/\r?\n/, 1);
      const delimiter =
        firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
      return parse(csv, {
        bom: true,
        skip_empty_lines: true,
        delimiter,
        trim: true,
        max_record_size: maxCsvRecordSize,
      });
    },
    existingNames: () =>
      db.person.findMany({
        where: { archivedAt: null },
        select: { firstName: true, lastName: true, email: true },
      }),
  };
}

export function identity(db: DatabaseReadClient) {
  return {
    async loadPerson(id: string): Promise<PersonState | null> {
      const person = await loadPerson(db, id);
      return person && { ...person, ...target(person) };
    },
    hasUserMembership: async (id: string) =>
      !!(await hasUserMembership(db, id)),
  };
}

/** Ids of the people merged into one of these, one step only. */
export async function mergedInto(db: DatabaseReadClient, personIds: string[]) {
  const merged = await db.person.findMany({
    where: { mergedIntoId: { in: personIds } },
    select: idOnly,
  });
  return merged.map(({ id }) => id);
}

/** The other modules a change to a person reaches. */
interface PersonEffects {
  readonly auth: Auth;
  readonly assignments: PersonAssignmentChanges;
  readonly assignPlaces: PlaceAssignment;
  readonly startRoutines: RoutineEvents;
}
export type PersonView = ReturnType<typeof filterPerson> | { id: string };
export function people(
  tx: Prisma.TransactionClient,
  actor: Actor,
  { auth, assignments, assignPlaces, startRoutines }: PersonEffects,
): PersonTransaction<PersonView> {
  const include = {
    memberships: { ...membershipSelect, where: activeMemberships() },
  };
  const view = (
    person: NonNullable<Awaited<ReturnType<typeof loadPerson>>>,
  ) => {
    const level = visibleLevel(actor, person);
    return level ? filterPerson(person, level) : { id: person.id };
  };

  return {
    ...identity(tx),
    async campusExists(id) {
      return !!(await tx.campus.findFirst({
        where: { id, archivedAt: null },
        select: idOnly,
      }));
    },
    async statusExists(id) {
      return !!(await tx.personStatus.findFirst({
        where: { id, archivedAt: null },
        select: idOnly,
      }));
    },
    async create(data) {
      const stored = {
        ...writable(data),
        firstName: data.firstName,
        lastName: data.lastName,
      };
      return view(await tx.person.create({ data: stored, include }));
    },
    async update(id, data) {
      return view(
        await tx.person.update({
          where: { id },
          data: writable(data),
          include,
        }),
      );
    },
    async setArchivedAt(id, archivedAt) {
      await tx.person.update({ where: { id }, data: { archivedAt } });
    },
    announceStatus: (personId, change, now) =>
      startRoutines({
        ...change,
        name: "person.status-changed.v1",
        eventId: randomUUID(),
        personId,
        effectiveOn: dayOf(now),
      }),
    revokeInvitations: (personId) =>
      auth.changeIdentityInTransaction({
        name: "accounts.revoke-invitations.v1",
        personId,
      }),
    revokeAccess: (personId, revokedAt) =>
      auth.changeIdentityInTransaction({
        name: "accounts.revoke-person-access.v1",
        personId,
        revokedAt,
      }),
    releasePositions: (personId, positions) =>
      assignments.change({
        name: "service-assignments.release-for-person.v1",
        personId,
        positions,
      }),
    assignPlaces: (personId) => assignPlaces({ personId }),
  };
}

export function relationships(
  tx: Prisma.TransactionClient,
): RelationshipTransaction {
  return {
    loadPerson: (id) => identity(tx).loadPerson(id),
    save: (key) =>
      tx.relationship.upsert({
        where: { sourceId_targetId_kind: key },
        update: { archivedAt: null },
        create: key,
      }),
    find: (id, personId) =>
      tx.relationship.findFirst({
        where: { id, OR: [{ sourceId: personId }, { targetId: personId }] },
      }),
    async archive(id, archivedAt) {
      await tx.relationship.update({ where: { id }, data: { archivedAt } });
    },
  };
}

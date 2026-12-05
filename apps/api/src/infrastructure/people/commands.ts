import { parse } from "csv-parse/sync";
import {
  changePerson,
  changePersonView,
  listPersonViews,
  mergePeople,
  type PersonViewTransaction,
  importPeople,
  previewPeopleImport,
  type ImportPreviewPort,
  changeRelationship,
  getInvitation,
  sendInvitation,
  type PersonState,
  type PersonTransaction,
  type RelationshipTransaction,
} from "@gemeinde/backend/people";
import type { Prisma, SavedView } from "@prisma/client";
import { hasUserMembership, type Access, type Actor } from "../../access";
import type { AgendaPersonReassignment } from "../../agenda-command";
import type { AccountReads } from "../../account-reads";
import type { Auth } from "../../auth";
import type { Database, DatabaseReadClient } from "../../database";
import type { GroupMembershipTransfers } from "../../groups-use-cases";
import type { PersonAssignmentChanges } from "../../service-planning-command";
import type { PeopleCommands } from "../../people-command";
import {
  loadPerson,
  membershipSelect,
  peopleActor,
  target,
  visibleLevel,
  writable,
} from "../../people-store";
import { activeMemberships, filterPerson } from "../../primitives";
import { verifyWriteActor } from "../../security";

import { mergeTransaction } from "./merge";

function views(tx: Prisma.TransactionClient): PersonViewTransaction<SavedView> {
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
        select: { id: true },
      }),
    async archive(id, archivedAt) {
      await tx.savedView.update({ where: { id }, data: { archivedAt } });
    },
  };
}

function importPreviewPort(db: DatabaseReadClient): ImportPreviewPort {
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
        max_record_size: 20000,
      });
    },
    existingNames: () =>
      db.person.findMany({
        where: { archivedAt: null },
        select: { firstName: true, lastName: true, email: true },
      }),
  };
}

function identity(db: DatabaseReadClient) {
  return {
    async loadPerson(id: string): Promise<PersonState | null> {
      const person = await loadPerson(db, id);
      return person && { ...person, ...target(person) };
    },
    hasUserMembership: async (id: string) =>
      !!(await hasUserMembership(db, id)),
  };
}

type PersonView = ReturnType<typeof filterPerson> | { id: string };
function people(
  tx: Prisma.TransactionClient,
  actor: Actor,
  auth: Auth,
  assignments: PersonAssignmentChanges,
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
        select: { id: true },
      }));
    },
    async statusExists(id) {
      return !!(await tx.personStatus.findFirst({
        where: { id, archivedAt: null },
        select: { id: true },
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
  };
}

function relationships(tx: Prisma.TransactionClient): RelationshipTransaction {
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

export function createPeopleCommands(
  db: Database,
  auth: Auth,
  access: Access,
  reassignAgendaPerson: AgendaPersonReassignment,
  memberships: GroupMembershipTransfers,
  assignments: PersonAssignmentChanges,
  accounts: AccountReads,
): PeopleCommands {
  function port<Tx>(
    actor: Actor,
    transaction: (tx: Prisma.TransactionClient) => Tx,
    protectAccess = false,
  ) {
    return {
      now: () => new Date(),
      inTransaction<T>(work: (tx: Tx) => Promise<T>) {
        return db.writeOwned(
          "people",
          actor.personId,
          (tx) =>
            protectAccess
              ? access.preserveAccessManagers(() => work(transaction(tx)))
              : work(transaction(tx)),
          verifyWriteActor(auth, access, actor),
        );
      },
    };
  }
  return {
    merge: (actor, command) =>
      mergePeople(
        command,
        peopleActor(actor),
        port(
          actor,
          (tx) =>
            mergeTransaction(
              tx,
              reassignAgendaPerson,
              memberships,
              assignments,
              auth.changeIdentityInTransaction.bind(auth),
              accounts.accountReference.bind(accounts),
            ),
          true,
        ),
      ),
    changeView: (actor, command) =>
      changePersonView<SavedView>(command, actor, port(actor, views)),
    listViews: (actor) =>
      listPersonViews(
        { name: "people.list-views.v1" },
        actor.accountId,
        (accountId) =>
          db.readClient("people").savedView.findMany({
            where: { accountId, archivedAt: null },
            orderBy: { name: "asc" },
          }),
      ),
    importCsv: (actor, command) =>
      importPeople<PersonView>(
        command,
        peopleActor(actor),
        port(actor, (tx) => ({
          ...people(tx, actor, auth, assignments),
          ...importPreviewPort(tx),
        })),
      ),
    previewImport: (actor, query) =>
      previewPeopleImport(
        query,
        peopleActor(actor),
        importPreviewPort(db.readClient("people")),
      ),
    changePerson: (actor, command) =>
      changePerson<PersonView>(
        command,
        peopleActor(actor),
        port(
          actor,
          (tx) => people(tx, actor, auth, assignments),
          command.name === "people.archive.v1",
        ),
      ),
    changeRelationship: (actor, command) =>
      changeRelationship(
        command,
        peopleActor(actor),
        port(actor, relationships),
      ),
    sendInvitation: (actor, command) =>
      sendInvitation(command, peopleActor(actor), {
        ...port(actor, (tx) => ({
          ...identity(tx),
          async send(id: string, canManageAccess: boolean) {
            await auth.issueInvitationInTransaction(
              { name: "accounts.issue-invitation.v1", personId: id },
              canManageAccess,
            );
          },
        })),
        invitation: (id) =>
          auth.getInvitationStatus({
            name: "accounts.get-invitation-status.v1",
            personId: id,
          }),
      }),
    getInvitation: (actor, personId) =>
      getInvitation(
        { name: "people.get-invitation.v1", personId },
        peopleActor(actor),
        {
          ...identity(db.readClient("people")),
          invitation: (id) =>
            auth.getInvitationStatus({
              name: "accounts.get-invitation-status.v1",
              personId: id,
            }),
        },
      ),
  };
}

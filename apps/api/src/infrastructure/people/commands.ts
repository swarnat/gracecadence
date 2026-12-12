import {
  changePerson,
  changePersonView,
  changeRelationship,
  getInvitation,
  importPeople,
  listPersonViews,
  mergePeople,
  previewPeopleImport,
  sendInvitation,
} from "@gemeinde/backend/people";
import type { Prisma, SavedView } from "@prisma/client";
import type { Access, Actor } from "../../access";
import type { AccountReads } from "../../account-reads";
import type { AgendaPersonReassignment } from "../../agenda-command";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { GroupMembershipTransfers } from "../../groups-use-cases";
import type { PeopleCommands } from "../../people-command";
import { peopleActor } from "../../people-store";
import type { PersonAssignmentChanges } from "../../service-planning-command";
import type { WriteDeps } from "../write-transaction";
import { mergeTransaction, type MergeDeps } from "./merge";
import {
  identity,
  importPreviewPort,
  people,
  relationships,
  views,
  type PersonView,
} from "./transactions";
import { peopleWrite } from "./write";

/** The providers app.ts injects, in this order. */
type PeopleCommandProviders = [
  db: Database,
  auth: Auth,
  access: Access,
  reassignAgendaPerson: AgendaPersonReassignment,
  memberships: GroupMembershipTransfers,
  assignments: PersonAssignmentChanges,
  accounts: AccountReads,
];
interface PeopleDeps extends WriteDeps {
  readonly assignments: PersonAssignmentChanges;
  readonly merge: MergeDeps;
}
type Command<Name extends keyof PeopleCommands> = Parameters<
  PeopleCommands[Name]
>[1];

/**
 * The transaction port of a people command. With `protectAccess`, the write
 * keeps at least one access manager.
 */
function port<Tx>(
  deps: PeopleDeps,
  actor: Actor,
  transaction: (tx: Prisma.TransactionClient) => Tx,
  protectAccess = false,
) {
  return {
    now: () => new Date(),
    inTransaction<T>(work: (tx: Tx) => Promise<T>) {
      return peopleWrite(deps, actor, (tx) =>
        protectAccess
          ? deps.access.preserveAccessManagers(() => work(transaction(tx)))
          : work(transaction(tx)),
      );
    },
  };
}

const personPort =
  (deps: PeopleDeps, actor: Actor) => (tx: Prisma.TransactionClient) =>
    people(tx, actor, deps.auth, deps.assignments);

function invitationStatus({ auth }: PeopleDeps) {
  return (personId: string) =>
    auth.getInvitationStatus({
      name: "accounts.get-invitation-status.v1",
      personId,
    });
}

function merge(deps: PeopleDeps, actor: Actor, command: Command<"merge">) {
  return mergePeople(
    command,
    peopleActor(actor),
    port(deps, actor, (tx) => mergeTransaction(tx, deps.merge), true),
  );
}

function listViews({ db }: PeopleDeps, actor: Actor) {
  return listPersonViews(
    { name: "people.list-views.v1" },
    actor.accountId,
    (accountId) =>
      db.readClient("people").savedView.findMany({
        where: { accountId, archivedAt: null },
        orderBy: { name: "asc" },
      }),
  );
}

function importCsv(
  deps: PeopleDeps,
  actor: Actor,
  command: Command<"importCsv">,
) {
  return importPeople<PersonView>(
    command,
    peopleActor(actor),
    port(deps, actor, (tx) => ({
      ...personPort(deps, actor)(tx),
      ...importPreviewPort(tx),
    })),
  );
}

function updatePerson(
  deps: PeopleDeps,
  actor: Actor,
  command: Command<"changePerson">,
) {
  return changePerson<PersonView>(
    command,
    peopleActor(actor),
    port(
      deps,
      actor,
      personPort(deps, actor),
      command.name === "people.archive.v1",
    ),
  );
}

function invite(
  deps: PeopleDeps,
  actor: Actor,
  command: Command<"sendInvitation">,
) {
  return sendInvitation(command, peopleActor(actor), {
    ...port(deps, actor, (tx) => ({
      ...identity(tx),
      async send(personId: string, canManageAccess: boolean) {
        await deps.auth.issueInvitationInTransaction(
          { name: "accounts.issue-invitation.v1", personId },
          canManageAccess,
        );
      },
    })),
    invitation: invitationStatus(deps),
  });
}

function invitation(deps: PeopleDeps, actor: Actor, personId: string) {
  return getInvitation(
    { name: "people.get-invitation.v1", personId },
    peopleActor(actor),
    {
      ...identity(deps.db.readClient("people")),
      invitation: invitationStatus(deps),
    },
  );
}

export function createPeopleCommands(
  ...[
    db,
    auth,
    access,
    reassignAgendaPerson,
    memberships,
    assignments,
    accounts,
  ]: PeopleCommandProviders
): PeopleCommands {
  const deps: PeopleDeps = {
    db,
    auth,
    access,
    assignments,
    merge: {
      reassignAgendaPerson,
      memberships,
      assignments,
      changeIdentity: auth.changeIdentityInTransaction.bind(auth),
      accountReference: accounts.accountReference.bind(accounts),
    },
  };
  return {
    merge: (actor, command) => merge(deps, actor, command),
    changeView: (actor, command) =>
      changePersonView<SavedView>(command, actor, port(deps, actor, views)),
    listViews: (actor) => listViews(deps, actor),
    importCsv: (actor, command) => importCsv(deps, actor, command),
    previewImport: (actor, query) =>
      previewPeopleImport(
        query,
        peopleActor(actor),
        importPreviewPort(db.readClient("people")),
      ),
    changePerson: (actor, command) => updatePerson(deps, actor, command),
    changeRelationship: (actor, command) =>
      changeRelationship(
        command,
        peopleActor(actor),
        port(deps, actor, relationships),
      ),
    sendInvitation: (actor, command) => invite(deps, actor, command),
    getInvitation: (actor, personId) => invitation(deps, actor, personId),
  };
}

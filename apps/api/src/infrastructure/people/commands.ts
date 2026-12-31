import {
  changePerson,
  changePersonView,
  changeRelationship,
  deletePerson,
  disclosePerson,
  getInvitation,
  importPeople,
  listPersonViews,
  mergePeople,
  previewPeopleImport,
  sendInvitation,
} from "@gemeinde/backend/people";
import type { PeopleDiscloseCommand } from "@gemeinde/contracts/disclosure";
import type { PeopleDeleteCommand } from "@gemeinde/contracts/people";
import type { Prisma, SavedView } from "@prisma/client";
import type { Access, Actor } from "../../access";
import type { AccountReads } from "../../account-reads";
import type { AgendaPersonReassignment } from "../../agenda-command";
import type { AuditReads } from "../../audit-reads";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import type { FollowUpTransfers } from "../../followups-use-cases";
import type { NewsletterTransfers } from "../../newsletters-use-cases";
import type { RoutineEvents, RoutineTransfers } from "../../routines-use-cases";
import type { GroupMembershipTransfers } from "../../groups-use-cases";
import { peopleActor } from "../../people-store";
import type {
  PlaceAssignment,
  RegistrationTransfers,
} from "../../registrations-use-cases";
import type { PersonAssignmentChanges } from "../../service-planning-command";
import type { UseCaseInput } from "../use-case-input";
import type { WriteDeps } from "../write-transaction";
import {
  disclosureTransaction,
  type DisclosureDeps,
  type PersonDisclosures,
} from "./disclosure";
import {
  deletionTransaction,
  type ErasureDeps,
  type PersonErasures,
} from "./erasure";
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
  transferRegistrations: RegistrationTransfers,
  assignPlaces: PlaceAssignment,
  erasures: PersonErasures,
  disclosures: PersonDisclosures,
  audit: AuditReads,
  transferFollowUps: FollowUpTransfers,
  transferRoutines: RoutineTransfers,
  startRoutines: RoutineEvents,
  transferNewsletters: NewsletterTransfers,
];
interface PeopleDeps extends WriteDeps {
  readonly assignments: PersonAssignmentChanges;
  readonly assignPlaces: PlaceAssignment;
  readonly startRoutines: RoutineEvents;
  readonly merge: MergeDeps;
  readonly erasure: ErasureDeps;
  readonly disclosure: DisclosureDeps;
}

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
    people(tx, actor, deps);

function invitationStatus({ auth }: PeopleDeps) {
  return (personId: string) =>
    auth.getInvitationStatus({
      personId,
    });
}

function merge(
  deps: PeopleDeps,
  actor: Actor,
  command: UseCaseInput<typeof mergePeople>,
) {
  return mergePeople(
    command,
    peopleActor(actor),
    port(deps, actor, (tx) => mergeTransaction(tx, deps.merge), true),
  );
}

function listViews(
  { db }: PeopleDeps,
  actor: Actor,
  query: UseCaseInput<typeof listPersonViews>,
) {
  return listPersonViews(query, actor.accountId, (accountId) =>
    db.readClient("people").savedView.findMany({
      where: { accountId, archivedAt: null },
      orderBy: { name: "asc" },
    }),
  );
}

function importCsv(
  deps: PeopleDeps,
  actor: Actor,
  command: UseCaseInput<typeof importPeople>,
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
  command: UseCaseInput<typeof changePerson>,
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
  command: UseCaseInput<typeof sendInvitation>,
) {
  return sendInvitation(command, peopleActor(actor), {
    ...port(deps, actor, (tx) => ({
      ...identity(tx),
      async send({ canManageAccess, ...invitation }) {
        await deps.auth.issueInvitationInTransaction(
          { name: "accounts.issue-invitation.v1", ...invitation },
          canManageAccess,
        );
      },
    })),
    invitation: invitationStatus(deps),
  });
}

function invitation(
  deps: PeopleDeps,
  actor: Actor,
  query: UseCaseInput<typeof getInvitation>,
) {
  return getInvitation(query, peopleActor(actor), {
    ...identity(deps.db.readClient("people")),
    invitation: invitationStatus(deps),
  });
}

function peopleDeps(
  ...[
    db,
    auth,
    access,
    reassignAgendaPerson,
    memberships,
    assignments,
    accounts,
    transferRegistrations,
    assignPlaces,
    erasures,
    disclosures,
    audit,
    transferFollowUps,
    transferRoutines,
    startRoutines,
    transferNewsletters,
  ]: PeopleCommandProviders
): PeopleDeps {
  return {
    db,
    auth,
    access,
    assignments,
    assignPlaces,
    startRoutines,
    merge: {
      reassignAgendaPerson,
      memberships,
      transferRegistrations,
      transferFollowUps,
      transferRoutines,
      transferNewsletters,
      assignments,
      changeIdentity: (command) => auth.changeIdentityInTransaction(command),
      accountReference: (personId) => accounts.accountReference(personId),
    },
    erasure: {
      erasures,
      accountReference: (personId) => accounts.accountReference(personId),
    },
    disclosure: {
      disclosures,
      accountReference: (personId) => accounts.accountReference(personId),
      audit,
      logAccess: (entry) => db.logAccess(entry),
    },
  };
}

export function createPeopleCommands(...providers: PeopleCommandProviders) {
  const deps = peopleDeps(...providers);
  const { db } = deps;
  return {
    merge: (actor: Actor, command: UseCaseInput<typeof mergePeople>) =>
      merge(deps, actor, command),
    changeView: (
      actor: Actor,
      command: UseCaseInput<typeof changePersonView>,
    ) => changePersonView<SavedView>(command, actor, port(deps, actor, views)),
    listViews: (actor: Actor, query: UseCaseInput<typeof listPersonViews>) =>
      listViews(deps, actor, query),
    importCsv: (actor: Actor, command: UseCaseInput<typeof importPeople>) =>
      importCsv(deps, actor, command),
    previewImport: (
      actor: Actor,
      query: UseCaseInput<typeof previewPeopleImport>,
    ) =>
      previewPeopleImport(
        query,
        peopleActor(actor),
        importPreviewPort(db.readClient("people")),
      ),
    changePerson: (actor: Actor, command: UseCaseInput<typeof changePerson>) =>
      updatePerson(deps, actor, command),
    deletePerson: (actor: Actor, command: PeopleDeleteCommand) =>
      deletePerson(
        peopleActor(actor),
        command,
        port(deps, actor, (tx) => deletionTransaction(tx, deps.erasure)),
      ),
    disclosePerson: (actor: Actor, command: PeopleDiscloseCommand) =>
      disclosePerson(
        peopleActor(actor),
        command,
        port(deps, actor, (tx) => disclosureTransaction(tx, deps.disclosure)),
      ),
    changeRelationship: (
      actor: Actor,
      command: UseCaseInput<typeof changeRelationship>,
    ) =>
      changeRelationship(
        command,
        peopleActor(actor),
        port(deps, actor, relationships),
      ),
    sendInvitation: (
      actor: Actor,
      command: UseCaseInput<typeof sendInvitation>,
    ) => invite(deps, actor, command),
    getInvitation: (actor: Actor, query: UseCaseInput<typeof getInvitation>) =>
      invitation(deps, actor, query),
  };
}
export type PeopleCommands = ReturnType<typeof createPeopleCommands>;

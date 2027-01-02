import {
  getInvitationQuery,
  importPeopleCommand,
  mergePeopleCommand,
  peopleAddRelationshipCommand,
  peopleArchiveCommand,
  peopleArchiveRelationshipCommand,
  peopleArchiveViewCommand,
  peopleCreateCommand,
  peopleDeleteCommand,
  peopleExportCsvQuery,
  peopleGetActivityQuery,
  peopleGetDetailsQuery,
  peopleGetHistoryQuery,
  peopleListNamesQuery,
  peopleListViewsQuery,
  peopleRestoreCommand,
  peopleSaveViewCommand,
  peopleSearchQuery,
  peopleUpdateCommand,
  previewPeopleImportQuery,
  sendInvitationCommand,
} from "@gemeinde/contracts/people";
import { peopleDiscloseCommand } from "@gemeinde/contracts/disclosure";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { ACCOUNT_READS } from "../account-reads";
import { AGENDA_PERSON_REASSIGNMENT } from "../agenda-command";
import { AUDIT_READS } from "../audit-reads";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import { FOLLOW_UP_TRANSFERS } from "../followups-use-cases";
import { NEWSLETTER_TRANSFERS } from "../newsletters-use-cases";
import { ROUTINE_EVENTS, ROUTINE_TRANSFERS } from "../routines-use-cases";
import { GROUP_MEMBERSHIP_TRANSFERS } from "../groups-use-cases";
import {
  createPeopleCommands,
  type PeopleCommands,
} from "../infrastructure/people/commands";
import type { PersonDisclosures } from "../infrastructure/people/disclosure";
import type { PersonErasures } from "../infrastructure/people/erasure";
import {
  createGuestCreation,
  createGuestReduction,
} from "../infrastructure/people/guests";
import {
  createPeopleQueries,
  type PeopleQueries,
} from "../infrastructure/people/queries";
import {
  GUEST_CREATION,
  GUEST_REDUCTION,
  GUEST_STATUS,
} from "../people-use-cases";
import {
  PLACE_ASSIGNMENT,
  REGISTRATION_TRANSFERS,
} from "../registrations-use-cases";
import { PERSON_ASSIGNMENT_CHANGES } from "../service-planning-command";
import { createPeopleMetrics } from "../infrastructure/people/metrics";
import { recordProvider } from "./record-provider";
import {
  METRIC_SOURCES,
  PEOPLE_QUERIES,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
} from "./tokens";

const PERSON_ERASURES = Symbol("person erasures");
const PERSON_DISCLOSURES = Symbol("person disclosures");
const PEOPLE_COMMANDS = Symbol("people commands");
export const PEOPLE_OPERATIONS = Symbol("people operations");

function peopleOperations({
  commands,
  queries,
}: {
  commands: PeopleCommands;
  queries: PeopleQueries;
}) {
  return {
    commands: [
      operation(peopleCreateCommand, commands.changePerson),
      operation(peopleUpdateCommand, commands.changePerson),
      operation(peopleArchiveCommand, commands.changePerson),
      operation(peopleRestoreCommand, commands.changePerson),
      operation(peopleDeleteCommand, commands.deletePerson),
      operation(peopleDiscloseCommand, commands.disclosePerson),
      operation(peopleAddRelationshipCommand, commands.changeRelationship),
      operation(peopleArchiveRelationshipCommand, commands.changeRelationship),
      operation(peopleSaveViewCommand, commands.changeView),
      operation(peopleArchiveViewCommand, commands.changeView),
      operation(sendInvitationCommand, commands.sendInvitation),
      operation(importPeopleCommand, commands.importCsv),
      operation(mergePeopleCommand, commands.merge),
    ],
    queries: [
      operation(peopleSearchQuery, queries.list),
      operation(peopleListNamesQuery, queries.names),
      operation(peopleGetDetailsQuery, queries.detail),
      operation(peopleGetActivityQuery, queries.activity),
      operation(peopleGetHistoryQuery, queries.history),
      operation(peopleExportCsvQuery, queries.exportCsv),
      operation(peopleListViewsQuery, commands.listViews),
      operation(getInvitationQuery, commands.getInvitation),
      operation(previewPeopleImportQuery, commands.previewImport),
    ],
  };
}
export type PeopleOperations = ReturnType<typeof peopleOperations>;

export const peopleProviders: Provider[] = [
  {
    provide: METRIC_SOURCES.people,
    inject: [Database],
    useFactory: createPeopleMetrics,
  },
  {
    provide: PEOPLE_QUERIES,
    inject: [Database, AUDIT_READS],
    useFactory: createPeopleQueries,
  },
  recordProvider(
    PERSON_ERASURES,
    PERSON_ERASURE,
    (erasures: PersonErasures) => erasures,
  ),
  recordProvider(
    PERSON_DISCLOSURES,
    { ...PERSON_DISCLOSURE },
    (disclosures: PersonDisclosures) => disclosures,
  ),
  {
    provide: PEOPLE_COMMANDS,
    inject: [
      Database,
      Auth,
      Access,
      AGENDA_PERSON_REASSIGNMENT,
      GROUP_MEMBERSHIP_TRANSFERS,
      PERSON_ASSIGNMENT_CHANGES,
      ACCOUNT_READS,
      REGISTRATION_TRANSFERS,
      PLACE_ASSIGNMENT,
      PERSON_ERASURES,
      PERSON_DISCLOSURES,
      AUDIT_READS,
      FOLLOW_UP_TRANSFERS,
      ROUTINE_TRANSFERS,
      ROUTINE_EVENTS,
      NEWSLETTER_TRANSFERS,
    ],
    useFactory: createPeopleCommands,
  },
  {
    provide: GUEST_CREATION,
    inject: [Database, GUEST_STATUS],
    useFactory: createGuestCreation,
  },
  {
    provide: GUEST_REDUCTION,
    inject: [Database, ACCOUNT_READS],
    useFactory: createGuestReduction,
  },
  recordProvider(
    PEOPLE_OPERATIONS,
    { commands: PEOPLE_COMMANDS, queries: PEOPLE_QUERIES },
    peopleOperations,
  ),
];

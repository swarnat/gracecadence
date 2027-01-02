import { features } from "../config";
import {
  eventDataAssignTypeCommand,
  eventDataGetQuery,
  eventDataListOverviewQuery,
  eventDataSaveValuesCommand,
  eventEntriesArchiveCommand,
  eventEntriesCreateCommand,
  eventEntriesGetQuery,
  eventEntriesListQuery,
  eventEntriesRestoreCommand,
  eventEntriesUpdateCommand,
  factKindsCreateCommand,
  factKindsListQuery,
  factKindsUpdateCommand,
  missingFactsListQuery,
  eventTypesCreateCommand,
  eventTypesListAgendaTeamsQuery,
  eventTypesListQuery,
  eventTypesUpdateCommand,
} from "@gemeinde/contracts/event-data";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createEventDataUseCases,
  type EventDataUseCases,
} from "../infrastructure/event-data/use-cases";
import { createEventFacts } from "../infrastructure/event-data/metrics";
import { recordProvider } from "./record-provider";
import { FACT_SOURCES } from "./tokens";

const EVENT_DATA_USE_CASES = Symbol("event data use cases");
export const EVENT_DATA_OPERATIONS = Symbol("event data operations");

function eventDataOperations({ eventData }: { eventData: EventDataUseCases }) {
  return {
    commands: [
      operation(eventTypesCreateCommand, eventData.changeType),
      operation(eventTypesUpdateCommand, eventData.changeType),
      operation(factKindsCreateCommand, eventData.facts.changeKind),
      operation(factKindsUpdateCommand, eventData.facts.changeKind),
      operation(eventDataAssignTypeCommand, eventData.changeData),
      operation(eventDataSaveValuesCommand, eventData.changeData),
      operation(eventEntriesCreateCommand, eventData.changeEntry),
      operation(eventEntriesUpdateCommand, eventData.changeEntry),
      operation(eventEntriesArchiveCommand, eventData.changeEntry),
      operation(eventEntriesRestoreCommand, eventData.changeEntry),
    ],
    queries: [
      operation(eventTypesListQuery, eventData.listTypes),
      operation(eventTypesListAgendaTeamsQuery, eventData.listAgendaTeams),
      operation(factKindsListQuery, eventData.facts.listKinds),
      operation(missingFactsListQuery, eventData.facts.listMissing),
      operation(eventDataListOverviewQuery, eventData.listOverview),
      operation(eventDataGetQuery, eventData.getData),
      operation(eventEntriesListQuery, eventData.listEntries),
      operation(eventEntriesGetQuery, eventData.getEntry),
    ],
  };
}
export type EventDataOperations = ReturnType<typeof eventDataOperations>;

export const eventDataProviders: Provider[] = [
  {
    provide: FACT_SOURCES.events,
    inject: [Database],
    useFactory: createEventFacts,
  },
  {
    provide: EVENT_DATA_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: (db: Database, auth: Auth, access: Access) =>
      createEventDataUseCases(db, auth, access, features.modules.agenda),
  },
  recordProvider(
    EVENT_DATA_OPERATIONS,
    { eventData: EVENT_DATA_USE_CASES },
    eventDataOperations,
  ),
];

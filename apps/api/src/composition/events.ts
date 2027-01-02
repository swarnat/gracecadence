import { features } from "../config";
import {
  appointmentsListStandaloneQuery,
  archiveEventCommand,
  archiveStandaloneAppointmentCommand,
  createEventCommand,
  createSeriesCommand,
  createStandaloneAppointmentCommand,
  eventGroupsArchiveCommand,
  eventGroupsCreateCommand,
  eventGroupsListVisibleQuery,
  eventGroupsRestoreCommand,
  eventGroupsUpdateCommand,
  eventsGetDetailsQuery,
  eventsListCalendarQuery,
  previewEventChangeQuery,
  rescheduleEventCommand,
  servicePlanListQuery,
  templateCommands,
  templateQueries,
  updateEventScheduleCommand,
  updateSeriesCommand,
  updateStandaloneAppointmentCommand,
  venuesCreateCommand,
  venuesListSelectableQuery,
  venuesUpdateCommand,
  type EventTemplateEffects,
} from "@gemeinde/contracts/events";
import {
  eventsDownloadPublicQuery,
  eventsGetPublicationQuery,
  eventsGetPublicQuery,
  eventsListPublicCampusesQuery,
  eventsListPublicQuery,
  eventsPublishCommand,
  eventsSubscribePublicQuery,
  eventsWithdrawCommand,
} from "@gemeinde/contracts/event-publication";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { AppConfig } from "../config";
import { Database } from "../database";
import { createTemplateType } from "../infrastructure/event-data/template-type";
import {
  createAppointmentCommands,
  type AppointmentCommands,
} from "../infrastructure/events/appointment-commands";
import {
  createEventCommands,
  type EventCommands,
} from "../infrastructure/events/event-commands";
import {
  createEventQueries,
  type EventQueries,
} from "../infrastructure/events/event-queries";
import {
  createPlanningCatalogCommands,
  type PlanningCatalogCommands,
} from "../infrastructure/events/planning-catalog-commands";
import {
  createEventPublication,
  createPublicEvents,
  type EventPublicationUseCases,
  type PublicEvents,
} from "../infrastructure/events/publication";
import { registerScheduleMailChecks } from "../infrastructure/events/schedule-mail";
import { createSeriesWorker } from "../infrastructure/events/series";
import {
  createTemplateUseCases,
  type EventTemplateUseCases,
} from "../infrastructure/events/templates";
import { createTemplateDemand } from "../infrastructure/service-planning/template-demand";
import { Mail } from "../mail";
import { PersonalServiceUpdates } from "../personal-service-updates";
import { limited, rateLimits, type PublicContext } from "../rate-limits";
import { EVENT_ASSIGNMENT_RECONCILIATION } from "../service-planning-command";
import { recordProvider } from "./record-provider";
import {
  AGENDA_CHANGE_TASKS,
  ASSIGNMENT_CHANGE_PREVIEW,
  EVENT_RESOURCE_BOOKINGS,
  PUBLIC_AREAS,
  PUBLISHED_EVENTS,
} from "./tokens";

const EVENT_COMMANDS = Symbol("event commands");
const EVENT_QUERIES = Symbol("event queries");
const APPOINTMENT_COMMANDS = Symbol("standalone appointment commands");
const PLANNING_CATALOG_COMMANDS = Symbol("planning catalog commands");
const EVENT_PUBLICATION = Symbol("event publication");
const PUBLIC_EVENTS = Symbol("public events");
const TEMPLATE_USE_CASES = Symbol("event template use cases");
const TEMPLATE_EFFECTS = Symbol("event template effects");
export const EVENT_OPERATIONS = Symbol("event operations");

type EventModule = {
  events: EventCommands;
  queries: EventQueries;
  appointments: AppointmentCommands;
  catalog: PlanningCatalogCommands;
  templates: EventTemplateUseCases;
  publication: EventPublicationUseCases;
  publicEvents: PublicEvents;
  auth: Auth;
};

function eventCommands({
  events,
  appointments,
  catalog,
  templates,
  publication,
}: EventModule) {
  return [
    operation(eventsPublishCommand, publication.publish),
    operation(eventsWithdrawCommand, publication.withdraw),
    operation(createEventCommand, events.create),
    operation(updateEventScheduleCommand, events.updateSchedule),
    operation(rescheduleEventCommand, events.reschedule),
    operation(archiveEventCommand, events.archive),
    operation(createSeriesCommand, events.createSeries),
    operation(updateSeriesCommand, events.updateSeries),
    operation(createStandaloneAppointmentCommand, appointments.create),
    operation(updateStandaloneAppointmentCommand, appointments.update),
    operation(archiveStandaloneAppointmentCommand, appointments.archive),
    operation(eventGroupsCreateCommand, catalog.changeEventGroup),
    operation(eventGroupsUpdateCommand, catalog.changeEventGroup),
    operation(eventGroupsArchiveCommand, catalog.changeEventGroup),
    operation(eventGroupsRestoreCommand, catalog.changeEventGroup),
    operation(venuesCreateCommand, catalog.changeVenue),
    operation(venuesUpdateCommand, catalog.changeVenue),
    operation(templateCommands.create, templates.create),
    operation(templateCommands.update, templates.update),
    operation(templateCommands.archive, templates.archive),
  ];
}

function eventQueries({
  events,
  queries,
  templates,
  publication,
}: EventModule) {
  return [
    operation(eventsGetPublicationQuery, publication.get),
    operation(previewEventChangeQuery, events.preview),
    operation(eventsListCalendarQuery, queries.listCalendar),
    operation(eventsGetDetailsQuery, queries.getDetails),
    operation(appointmentsListStandaloneQuery, queries.listStandalone),
    operation(servicePlanListQuery, queries.listServicePlan),
    operation(eventGroupsListVisibleQuery, queries.listEventGroups),
    operation(venuesListSelectableQuery, queries.listVenues),
    operation(templateQueries.list, templates.list),
    operation(templateQueries.options, templates.options),
  ];
}

/** Queries without sign-in, limited per client address. */
function publicQueries({ auth, publicEvents }: EventModule) {
  const open = <Query, Result>(read: (query: Query) => Promise<Result>) =>
    limited(
      auth.rateLimit,
      rateLimits.publicPages,
      (_: PublicContext, query: Query) => read(query),
    );
  return [
    operation(eventsListPublicQuery, open(publicEvents.list)),
    operation(eventsListPublicCampusesQuery, open(publicEvents.campuses)),
    operation(eventsGetPublicQuery, open(publicEvents.get)),
    operation(eventsSubscribePublicQuery, open(publicEvents.subscribe)),
    operation(eventsDownloadPublicQuery, open(publicEvents.download)),
  ];
}

function eventOperations(module: EventModule) {
  return {
    commands: eventCommands(module),
    queries: eventQueries(module),
    publicQueries: publicQueries(module),
  };
}
export type EventOperations = ReturnType<typeof eventOperations>;

/** A new event from a template gets its event type and service demand. */
function templateEffects(db: Database): EventTemplateEffects {
  const demand = createTemplateDemand(db);
  const type = createTemplateType(db);
  return {
    async initialize(eventId, template) {
      await type(eventId, template.eventTypeId);
      await demand(eventId, template.services);
    },
  };
}

export const eventProviders: Provider[] = [
  {
    provide: TEMPLATE_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: (db: Database, auth: Auth, access: Access) =>
      createTemplateUseCases(db, auth, access, features.modules.resources),
  },
  {
    provide: TEMPLATE_EFFECTS,
    inject: [Database],
    useFactory: templateEffects,
  },
  {
    provide: APPOINTMENT_COMMANDS,
    inject: [Database, Auth, Access, EVENT_RESOURCE_BOOKINGS],
    useFactory: createAppointmentCommands,
  },
  {
    provide: EVENT_QUERIES,
    inject: [Database],
    useFactory: createEventQueries,
  },
  {
    provide: PLANNING_CATALOG_COMMANDS,
    inject: [Database, Auth, Access],
    useFactory: createPlanningCatalogCommands,
  },
  {
    provide: EVENT_PUBLICATION,
    inject: [Database, Auth, Access],
    useFactory: createEventPublication,
  },
  {
    provide: PUBLIC_EVENTS,
    inject: [Database],
    useFactory: createPublicEvents,
  },
  {
    provide: PUBLISHED_EVENTS,
    inject: [PUBLIC_EVENTS],
    useFactory:
      ({ list }: PublicEvents) =>
      (campusId: string | null) =>
        list({
          name: "events.list-public.v1",
          filter: { campusId: campusId ?? undefined },
        }),
  },
  {
    provide: PUBLIC_AREAS.events,
    inject: [PUBLIC_EVENTS],
    useFactory: ({ available }: PublicEvents) => available,
  },
  {
    provide: EVENT_COMMANDS,
    inject: [
      Database,
      Auth,
      Access,
      Mail,
      AppConfig,
      PersonalServiceUpdates,
      EVENT_ASSIGNMENT_RECONCILIATION,
      EVENT_RESOURCE_BOOKINGS,
      TEMPLATE_EFFECTS,
      AGENDA_CHANGE_TASKS,
      ASSIGNMENT_CHANGE_PREVIEW,
    ],
    useFactory: createEventCommands,
  },
  {
    provide: Symbol("series worker"),
    inject: [Database, Mail, EVENT_RESOURCE_BOOKINGS, TEMPLATE_EFFECTS],
    useFactory: createSeriesWorker,
  },
  {
    // Keeps outdated schedule notices from going out.
    provide: Symbol("schedule mail checks"),
    inject: [Database, Mail],
    useFactory: (db: Database, mail: Mail) => ({
      onModuleInit: () =>
        registerScheduleMailChecks(db, mail, features.modules),
    }),
  },
  recordProvider(
    EVENT_OPERATIONS,
    {
      events: EVENT_COMMANDS,
      queries: EVENT_QUERIES,
      appointments: APPOINTMENT_COMMANDS,
      catalog: PLANNING_CATALOG_COMMANDS,
      templates: TEMPLATE_USE_CASES,
      publication: EVENT_PUBLICATION,
      publicEvents: PUBLIC_EVENTS,
      auth: Auth,
    },
    eventOperations,
  ),
];

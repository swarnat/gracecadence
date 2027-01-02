import {
  availabilityCommands,
  availabilityQueries,
  requestServiceAssignmentCommand,
  serviceAssignmentsAnswerLinkCommand,
  serviceAssignmentsAnswerMineCommand,
  serviceAssignmentsListCandidatesQuery,
  serviceAssignmentsListMineQuery,
  serviceAssignmentsPreviewLinkQuery,
  serviceCategoriesArchiveCommand,
  serviceCategoriesCreateCommand,
  serviceCategoriesListQuery,
  serviceCategoriesRenameCommand,
  serviceCategoriesRestoreCommand,
  servicesCreateCommand,
  servicesListSelectableQuery,
  servicesUpdateCommand,
  setServiceDemandCommand,
  swapCommands,
  swapQueries,
  watchMyServiceAssignmentsQuery,
  withdrawServiceAssignmentCommand,
} from "@gemeinde/contracts/service-planning";
import type { Provider } from "@nestjs/common";
import { Access } from "../access";
import { AssignmentStreamService } from "../assignment-stream";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { AppConfig } from "../config";
import { Database } from "../database";
import { createAssignmentWorker } from "../infrastructure/service-planning/assignment-workflow";
import {
  createAvailability,
  type AvailabilityUseCases,
} from "../infrastructure/service-planning/availability";
import { createAssignmentChangePreview } from "../infrastructure/service-planning/change-preview";
import {
  createServicePlanningCommands,
  type ServicePlanningCommands,
} from "../infrastructure/service-planning/commands";
import { createEventAssignmentReconciliation } from "../infrastructure/service-planning/event-assignment-reconciliation";
import { createPersonAssignmentChanges } from "../infrastructure/service-planning/person-assignment-changes";
import {
  createServicePlanningQueries,
  type ServicePlanningQueries,
} from "../infrastructure/service-planning/queries";
import { registerServiceRequestMail } from "../infrastructure/service-planning/service-request-mail";
import {
  createSwapUseCases,
  registerSwapMailCheck,
  type SwapUseCases,
} from "../infrastructure/service-planning/swaps";
import { createServiceNotifications } from "../infrastructure/service-planning/service-request-notice";
import { Mail } from "../mail";
import { PersonalServiceUpdates } from "../personal-service-updates";
import { limited, rateLimits } from "../rate-limits";
import {
  EVENT_ASSIGNMENT_RECONCILIATION,
  PERSON_ASSIGNMENT_CHANGES,
} from "../service-planning-command";
import { createServiceErasure } from "../infrastructure/service-planning/erasure";
import { createServiceMetrics } from "../infrastructure/service-planning/metrics";
import { recordProvider } from "./record-provider";
import {
  ASSIGNMENT_CHANGE_PREVIEW,
  METRIC_SOURCES,
  NOTIFICATION_SOURCES,
  NOTIFIER,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
  READABLE_WIKI_AREAS,
} from "./tokens";
import { createServiceDisclosure } from "../infrastructure/service-planning/disclosure";

const SERVICE_PLANNING_COMMANDS = Symbol("service planning commands");
const SERVICE_PLANNING_QUERIES = Symbol("service planning queries");
const AVAILABILITY_USE_CASES = Symbol("service availability use cases");
const SWAP_USE_CASES = Symbol("service swap use cases");
export const SERVICE_PLANNING_OPERATIONS = Symbol(
  "service planning operations",
);

type ServicePlanningModule = {
  commands: ServicePlanningCommands;
  queries: ServicePlanningQueries;
  availability: AvailabilityUseCases;
  swaps: SwapUseCases;
  streams: AssignmentStreamService;
  auth: Auth;
};
type LinkContext = { ip?: string };

function planningCommands({
  commands,
  availability,
  swaps,
}: ServicePlanningModule) {
  return [
    operation(serviceCategoriesCreateCommand, commands.changeCategory),
    operation(serviceCategoriesRenameCommand, commands.changeCategory),
    operation(serviceCategoriesArchiveCommand, commands.changeCategory),
    operation(serviceCategoriesRestoreCommand, commands.changeCategory),
    operation(servicesCreateCommand, commands.changeService),
    operation(servicesUpdateCommand, commands.changeService),
    operation(setServiceDemandCommand, commands.setDemand),
    operation(withdrawServiceAssignmentCommand, commands.withdrawAssignment),
    operation(requestServiceAssignmentCommand, commands.requestAssignment),
    operation(serviceAssignmentsAnswerMineCommand, commands.answerMine),
    operation(availabilityCommands.create, availability.create),
    operation(availabilityCommands.update, availability.update),
    operation(availabilityCommands.delete, availability.remove),
    operation(availabilityCommands.preference, availability.preference),
    operation(swapCommands.propose, swaps.propose),
    operation(swapCommands.respond, swaps.respond),
    operation(swapCommands.approve, swaps.approve),
  ];
}

function planningQueries({
  queries,
  availability,
  swaps,
  streams,
}: ServicePlanningModule) {
  return [
    operation(serviceCategoriesListQuery, queries.listCategories),
    operation(servicesListSelectableQuery, queries.listServices),
    operation(serviceAssignmentsListCandidatesQuery, queries.candidates),
    operation(serviceAssignmentsListMineQuery, queries.mine),
    operation(watchMyServiceAssignmentsQuery, streams.watch),
    operation(availabilityQueries.absences, availability.absences),
    operation(availabilityQueries.preferences, availability.preferences),
    operation(swapQueries.candidates, swaps.candidates),
    operation(swapQueries.mine, swaps.mine),
    operation(swapQueries.pending, swaps.pending),
  ];
}

/** Operations behind mailed links, limited per client address. */
function linkOperations({
  commands,
  queries,
  swaps,
  auth,
}: ServicePlanningModule) {
  const serviceLink = <Command, Result>(
    handler: (command: Command) => Promise<Result>,
  ) =>
    limited(
      auth.rateLimit,
      rateLimits.serviceLink,
      (_: LinkContext, command: Command) => handler(command),
    );
  const swapLink = <Command, Result>(
    handler: (command: Command) => Promise<Result>,
  ) =>
    limited(
      auth.rateLimit,
      rateLimits.swapLink,
      (_: LinkContext, command: Command) => handler(command),
    );
  return {
    publicQueries: [
      operation(
        serviceAssignmentsPreviewLinkQuery,
        serviceLink(queries.previewLink),
      ),
      operation(swapQueries.preview, swapLink(swaps.previewLink)),
    ],
    credentials: [
      operation(
        serviceAssignmentsAnswerLinkCommand,
        serviceLink(commands.answerLink),
      ),
      operation(swapCommands.respondLink, swapLink(swaps.respondLink)),
    ],
  };
}

function servicePlanningOperations(module: ServicePlanningModule) {
  return {
    commands: planningCommands(module),
    queries: planningQueries(module),
    ...linkOperations(module),
  };
}
export type ServicePlanningOperations = ReturnType<
  typeof servicePlanningOperations
>;

/** Expires open swaps and keeps outdated service mails from going out. */
function serviceMailHooks(db: Database, mail: Mail, swaps: SwapUseCases) {
  return {
    onModuleInit() {
      registerSwapMailCheck(db, mail);
      registerServiceRequestMail(db, mail);
    },
    onApplicationBootstrap: () => mail.swapExpirations(swaps.expire),
  };
}

export const servicePlanningProviders: Provider[] = [
  {
    provide: METRIC_SOURCES.services,
    inject: [Database],
    useFactory: createServiceMetrics,
  },
  PersonalServiceUpdates,
  AssignmentStreamService,
  {
    provide: ASSIGNMENT_CHANGE_PREVIEW,
    inject: [Database],
    useFactory: createAssignmentChangePreview,
  },
  {
    provide: AVAILABILITY_USE_CASES,
    inject: [Database, Auth, Access],
    useFactory: createAvailability,
  },
  {
    provide: SWAP_USE_CASES,
    inject: [Database, Auth, Access, AppConfig, Mail, PersonalServiceUpdates],
    useFactory: createSwapUseCases,
  },
  {
    provide: SERVICE_PLANNING_QUERIES,
    inject: [Database, READABLE_WIKI_AREAS],
    useFactory: createServicePlanningQueries,
  },
  {
    provide: SERVICE_PLANNING_COMMANDS,
    inject: [
      Database,
      Auth,
      Access,
      Mail,
      AppConfig,
      PersonalServiceUpdates,
      NOTIFIER,
    ],
    useFactory: createServicePlanningCommands,
  },
  {
    provide: PERSON_DISCLOSURE.servicePlanning,
    inject: [Database],
    useFactory: createServiceDisclosure,
  },
  {
    provide: PERSON_ERASURE.servicePlanning,
    inject: [Database],
    useFactory: createServiceErasure,
  },
  {
    provide: PERSON_ASSIGNMENT_CHANGES,
    inject: [Database],
    useFactory: createPersonAssignmentChanges,
  },
  {
    provide: EVENT_ASSIGNMENT_RECONCILIATION,
    inject: [Database, Mail, AppConfig, NOTIFIER],
    useFactory: createEventAssignmentReconciliation,
  },
  {
    provide: Symbol("assignment worker"),
    inject: [Database, Mail, NOTIFIER],
    useFactory: createAssignmentWorker,
  },
  {
    provide: NOTIFICATION_SOURCES.SERVICE,
    inject: [Database],
    useFactory: createServiceNotifications,
  },
  {
    provide: Symbol("service mail hooks"),
    inject: [Database, Mail, SWAP_USE_CASES],
    useFactory: serviceMailHooks,
  },
  recordProvider(
    SERVICE_PLANNING_OPERATIONS,
    {
      commands: SERVICE_PLANNING_COMMANDS,
      queries: SERVICE_PLANNING_QUERIES,
      availability: AVAILABILITY_USE_CASES,
      swaps: SWAP_USE_CASES,
      streams: AssignmentStreamService,
      auth: Auth,
    },
    servicePlanningOperations,
  ),
];

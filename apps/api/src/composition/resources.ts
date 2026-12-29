import { features } from "../config";
import { canEditEvent } from "@gemeinde/backend/events";
import {
  resourceCommands,
  resourceQueries,
} from "@gemeinde/contracts/resources";
import type { Provider } from "@nestjs/common";
import { Access, allows, principal } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createEventResourceBookings,
  createMeetingResourceBookings,
  createResources,
  type ResourceUseCases,
} from "../infrastructure/resources/resources";
import { Mail } from "../mail";
import { verifyWriteActor } from "../security";
import { createBookingErasure } from "../infrastructure/resources/erasure";
import { recordProvider } from "./record-provider";
import {
  EVENT_RESOURCE_BOOKINGS,
  MEETING_RESOURCE_BOOKINGS,
  PERSON_ERASURE,
} from "./tokens";

const RESOURCES = Symbol("resource use cases");
export const RESOURCE_OPERATIONS = Symbol("resource operations");

function resourceOperations({ resources }: { resources: ResourceUseCases }) {
  return {
    commands: [
      operation(resourceCommands.create, resources.create),
      operation(resourceCommands.update, resources.update),
      operation(resourceCommands.archive, resources.archive),
      operation(resourceCommands.book, resources.book),
      operation(resourceCommands.decide, resources.decide),
      operation(resourceCommands.decideSeries, resources.decideSeries),
    ],
    queries: [
      operation(resourceQueries.options, resources.options),
      operation(resourceQueries.list, resources.list),
      operation(resourceQueries.bookings, resources.bookings),
      operation(resourceQueries.check, resources.check),
    ],
  };
}
export type ResourceOperations = ReturnType<typeof resourceOperations>;

export const resourceProviders: Provider[] = [
  {
    provide: EVENT_RESOURCE_BOOKINGS,
    inject: [Database],
    useFactory: (db: Database) =>
      createEventResourceBookings(db, features.modules.resources),
  },
  {
    provide: MEETING_RESOURCE_BOOKINGS,
    inject: [Database],
    useFactory: (db: Database) =>
      createMeetingResourceBookings(db, features.modules.resources),
  },
  {
    provide: PERSON_ERASURE.resources,
    inject: [Database],
    useFactory: createBookingErasure,
  },
  {
    provide: RESOURCES,
    inject: [Database, Auth, Access, Mail],
    useFactory: (db: Database, auth: Auth, access: Access, mail: Mail) =>
      createResources(db, {
        verify: (actor) => verifyWriteActor(auth, access, actor),
        can: (actor, right, target) => allows(actor.rights, right, target),
        seesUserGroups: (actor) => allows(actor.rights, "access.manage"),
        lock: (key) => db.lockUntilCommit(key),
        canEditEvent: (actor, target) => canEditEvent(principal(actor), target),
        notify: (key, message) => mail.enqueue(key, message),
      }),
  },
  recordProvider(
    RESOURCE_OPERATIONS,
    { resources: RESOURCES },
    resourceOperations,
  ),
];

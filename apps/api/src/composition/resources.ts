import { features } from "../config";
import { canEditEvent } from "@gemeinde/backend/events";
import { maySeeEvent, meetingCapabilities } from "@gemeinde/backend/meetings";
import type { BookingOccasion } from "@gemeinde/backend/resources";
import {
  resourceCommands,
  resourceQueries,
} from "@gemeinde/contracts/resources";
import type { Provider } from "@nestjs/common";
import { Access, allows, personWhere, principal, type Actor } from "../access";
import { Auth } from "../auth";
import { operation } from "../command-registry";
import { Database } from "../database";
import {
  createEventResourceBookings,
  createMeetingResourceBookings,
  createResources,
  type ResourceUseCases,
} from "../infrastructure/resources/resources";
import { createResourceUse } from "../infrastructure/resources/usage";
import { Mail } from "../mail";
import { ownMemberships } from "../primitives";
import { verifyWriteActor } from "../security";
import { createBookingErasure } from "../infrastructure/resources/erasure";
import { recordProvider } from "./record-provider";
import {
  EVENT_RESOURCE_BOOKINGS,
  MEETING_RESOURCE_BOOKINGS,
  PERSON_DISCLOSURE,
  PERSON_ERASURE,
  USAGE_SOURCES,
} from "./tokens";
import { createBookingDisclosure } from "../infrastructure/resources/disclosure";

const RESOURCES = Symbol("resource use cases");
export const RESOURCE_OPERATIONS = Symbol("resource operations");

function resourceOperations({ resources }: { resources: ResourceUseCases }) {
  return {
    commands: [
      operation(resourceCommands.create, resources.create),
      operation(resourceCommands.update, resources.update),
      operation(resourceCommands.archive, resources.archive),
      operation(resourceCommands.book, resources.book),
      operation(resourceCommands.annotate, resources.annotate),
      operation(resourceCommands.decide, resources.decide),
      operation(resourceCommands.decideSeries, resources.decideSeries),
    ],
    queries: [
      operation(resourceQueries.options, resources.options),
      operation(resourceQueries.list, resources.list),
      operation(resourceQueries.bookings, resources.bookings),
      operation(resourceQueries.openRequests, resources.openRequests),
      operation(resourceQueries.check, resources.check),
    ],
  };
}
export type ResourceOperations = ReturnType<typeof resourceOperations>;

/** The same rules as in the calendar and on the page of the group. */
function seesOccasion(actor: Actor, occasion: BookingOccasion) {
  if (occasion.kind === "meeting")
    return meetingCapabilities(principal(actor), occasion.group).canRead;
  const { campusId, eventGroupId } = occasion;
  return eventGroupId
    ? maySeeEvent(principal(actor), { campusId, eventGroupId })
    : allows(actor.rights, "calendar.read", { campusId });
}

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
    provide: PERSON_DISCLOSURE.resources,
    inject: [Database],
    useFactory: createBookingDisclosure,
  },
  {
    provide: PERSON_ERASURE.resources,
    inject: [Database],
    useFactory: createBookingErasure,
  },
  {
    provide: USAGE_SOURCES.resources,
    inject: [Database],
    useFactory: (db: Database) =>
      features.modules.resources ? createResourceUse(db) : null,
  },
  {
    provide: RESOURCES,
    inject: [Database, Auth, Access, Mail],
    useFactory: (db: Database, auth: Auth, access: Access, mail: Mail) =>
      createResources(db, {
        verify: (actor) => verifyWriteActor(auth, access, actor),
        can: (actor, right, target) => allows(actor.rights, right, target),
        seesOccasion,
        visiblePeople: (actor) => personWhere(actor),
        ownMemberships: ({ personId }) => ownMemberships(personId),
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

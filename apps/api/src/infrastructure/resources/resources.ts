import type { AccountActor } from "@gemeinde/contracts/accounts";
import { systemClock, UseCaseError } from "@gemeinde/foundation";
import {
  annotateBooking,
  archiveResource,
  bookResource,
  checkAvailability,
  decideBooking,
  decideBookingSeries,
  listOpenRequests,
  listResourceBookings,
  listResources,
  saveResource,
  type ResourceActor,
  type ResourceStore,
} from "@gemeinde/backend/resources";
import type {
  resourceCommands,
  resourceQueries,
} from "@gemeinde/contracts/resources";
import type { z } from "zod";
import { store, type Ports, type Tx } from "./store";

export { createEventResourceBookings } from "./event-bookings";
export { createMeetingResourceBookings } from "./meeting-bookings";

type Database = {
  readOwned<T>(owner: "resources", work: (tx: Tx) => Promise<T>): Promise<T>;
  writeOwned<T>(
    owner: "resources",
    actorId: string | null,
    work: (tx: Tx) => Promise<T>,
    verify?: () => Promise<void>,
  ): Promise<T>;
};
type Deps = { db: Database; ports: Ports };
type Work<T> = (repo: ResourceStore, who: ResourceActor) => Promise<T>;
type Command<Kind extends keyof typeof resourceCommands> = z.output<
  (typeof resourceCommands)[Kind]
>;
type Query<Kind extends keyof typeof resourceQueries> = z.output<
  (typeof resourceQueries)[Kind]
>;

function translateBookingConflict(error: unknown): never {
  if (
    error instanceof Error &&
    (error.message.includes("Booking_confirmed_resource_period_excl") ||
      error.message.includes("23P01"))
  )
    throw UseCaseError.conflict(
      "Die Ressource ist in diesem Zeitraum bereits belegt.",
    );
  throw error;
}

function resourceActor({ ports }: Deps, actor: AccountActor): ResourceActor {
  return {
    ...actor,
    can: (...args) => ports.can(actor, ...args),
    seesOccasion: (occasion) => ports.seesOccasion(actor, occasion),
  };
}

function read<T>(deps: Deps, actor: AccountActor, work: Work<T>) {
  return deps.db.readOwned("resources", (tx) =>
    work(store(tx, actor, deps.ports), resourceActor(deps, actor)),
  );
}

function write<T>(deps: Deps, actor: AccountActor, work: Work<T>) {
  return deps.db
    .writeOwned(
      "resources",
      actor.personId,
      (tx) => work(store(tx, actor, deps.ports), resourceActor(deps, actor)),
      deps.ports.verify(actor),
    )
    .catch(translateBookingConflict);
}

/** Campuses the actor manages resources for, with their venues and groups. */
async function options({ ports }: Deps, tx: Tx, actor: AccountActor) {
  const campuses = (
    await tx.campus.findMany({
      where: { archivedAt: null },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    })
  ).filter(({ id }) => ports.can(actor, "resource.manage", { campusId: id }));
  if (!campuses.length) return { campuses: [], venues: [], groups: [] };
  const ids = campuses.map(({ id }) => id);
  const fields = { id: true, name: true, campusId: true } as const;
  const [venues, groups] = await Promise.all([
    tx.venue.findMany({
      where: { campusId: { in: ids }, archivedAt: null },
      select: fields,
      orderBy: { name: "asc" },
    }),
    tx.group.findMany({
      where: {
        state: "ACTIVE",
        OR: [{ campusId: { in: ids } }, { campusId: null }],
        // Groups that grant rights stay hidden, unless one approves already.
        ...(!ports.seesUserGroups(actor) && {
          AND: {
            OR: [
              { type: { purpose: { not: "USER" } } },
              { approvingResources: { some: { campusId: { in: ids } } } },
            ],
          },
        }),
      },
      select: fields,
      orderBy: { name: "asc" },
    }),
  ]);
  return { campuses, venues, groups };
}

export function createResources(db: Database, ports: Ports) {
  const deps: Deps = { db, ports };
  return {
    options: (actor: AccountActor) =>
      db.readOwned("resources", (tx) => options(deps, tx, actor)),
    create: (actor: AccountActor, { input }: Command<"create">) =>
      write(deps, actor, (repo, who) =>
        saveResource(repo, who, input, { now: new Date() }),
      ),
    update: (actor: AccountActor, { resourceId, input }: Command<"update">) =>
      write(deps, actor, (repo, who) =>
        saveResource(repo, who, input, { id: resourceId, now: new Date() }),
      ),
    archive: (actor: AccountActor, { resourceId }: Command<"archive">) =>
      write(deps, actor, (repo, who) =>
        archiveResource(repo, who, resourceId, new Date()),
      ),
    list: (actor: AccountActor, { filter }: Query<"list">) =>
      read(deps, actor, (repo, who) => listResources(repo, who, filter)),
    bookings: (actor: AccountActor, { filter }: Query<"bookings">) =>
      read(deps, actor, (repo, who) => listResourceBookings(repo, who, filter)),
    openRequests: (actor: AccountActor, query: Query<"openRequests">) =>
      read(deps, actor, (repo, who) =>
        listOpenRequests(who, query, { ...repo, ...systemClock }),
      ),
    check: (actor: AccountActor, { input }: Query<"check">) =>
      read(deps, actor, (repo, who) => checkAvailability(repo, who, input)),
    book: (actor: AccountActor, { input }: Command<"book">) =>
      write(deps, actor, (repo, who) => bookResource(repo, who, input)),
    annotate: (actor: AccountActor, command: Command<"annotate">) =>
      write(deps, actor, (repo, who) => annotateBooking(who, command, repo)),
    decide: (actor: AccountActor, { bookingId, input }: Command<"decide">) =>
      write(deps, actor, (repo, who) =>
        decideBooking(repo, who, bookingId, input),
      ),
    decideSeries: (actor: AccountActor, command: Command<"decideSeries">) =>
      write(deps, actor, (repo, who) =>
        decideBookingSeries(who, command, { ...repo, ...systemClock }),
      ),
  };
}
export type ResourceUseCases = ReturnType<typeof createResources>;

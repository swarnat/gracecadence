import { Prisma } from "@prisma/client";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import { UseCaseError } from "@gemeinde/foundation";
import {
  archiveResource,
  bookResource,
  checkAvailability,
  decideBooking,
  listResourceBookings,
  listResources,
  saveResource,
  type ResourceActor,
  type ResourceStore,
  type ResourceUseCases,
} from "@gemeinde/backend/resources";
import { store, type Ports, type Tx } from "./store";

export { createEventResourceBookings } from "./event-bookings";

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
type DecisionInput = Parameters<ResourceUseCases["decide"]>[2];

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

function isRetryableApprovalAbort(error: unknown): boolean {
  // Prisma keeps the SQLSTATE in metadata for the transactional pg-boss query.
  if (error instanceof Prisma.PrismaClientKnownRequestError)
    return error.code === "P2010" && error.meta?.code === "40001";
  // Prisma 6 exposes the GiST deadlock code in the connector message.
  return (
    error instanceof Prisma.PrismaClientUnknownRequestError &&
    error.message.includes('QueryError(PostgresError { code: "40P01",')
  );
}

function resourceActor({ ports }: Deps, actor: AccountActor): ResourceActor {
  return { ...actor, can: (...args) => ports.can(actor, ...args) };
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
      },
      select: fields,
      orderBy: { name: "asc" },
    }),
  ]);
  return { campuses, venues, groups };
}

async function decide(
  deps: Deps,
  actor: AccountActor,
  id: string,
  input: DecisionInput,
) {
  const writeDecision = () =>
    write(deps, actor, (repo, who) => decideBooking(repo, who, id, input));
  try {
    return await writeDecision();
  } catch (error) {
    if (input.status !== "CONFIRMED" || !isRetryableApprovalAbort(error))
      throw error;
    // Re-run authorization and the overlap check in a fresh transaction.
    return writeDecision();
  }
}

export function createResources(db: Database, ports: Ports): ResourceUseCases {
  const deps: Deps = { db, ports };
  return {
    options: (actor) =>
      db.readOwned("resources", (tx) => options(deps, tx, actor)),
    save: (actor, input, id) =>
      write(deps, actor, (repo, who) =>
        saveResource(repo, who, input, { id, now: new Date() }),
      ),
    archive: (actor, id) =>
      write(deps, actor, (repo, who) =>
        archiveResource(repo, who, id, new Date()),
      ),
    list: (actor, filter) =>
      read(deps, actor, (repo, who) => listResources(repo, who, filter)),
    bookings: (actor, filter) =>
      read(deps, actor, (repo, who) => listResourceBookings(repo, who, filter)),
    check: (actor, input) =>
      read(deps, actor, (repo, who) => checkAvailability(repo, who, input)),
    book: (actor, input) =>
      write(deps, actor, (repo, who) => bookResource(repo, who, input)),
    decide: (actor, id, input) => decide(deps, actor, id, input),
  };
}

import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  BookingDecision,
  BookingInput,
  BookingListFilter,
  BookingView,
  ResourceInput,
  ResourceView,
  ResourcesFilter,
  ResourceOptions,
} from "@gemeinde/contracts/resources";
import { UseCaseError } from "@gemeinde/foundation";
import {
  bookingDecision,
  bookingPeriod,
  bookingStatus,
} from "../domain/booking.js";

export type Resource = ResourceInput & { id: string; archivedAt: Date | null };
export type Booking = Omit<BookingView, "startsAt" | "endsAt"> & {
  startsAt: Date;
  endsAt: Date;
  requestedById: string | null;
};
export type BookingPeriod = Pick<Booking, "startsAt" | "endsAt">;
export type ResourceRight =
  "resource.read" | "resource.manage" | "resource.approve" | "resource.book";
export type ResourceActor = Pick<AccountActor, "personId" | "simulation"> & {
  can(
    right: ResourceRight,
    target: { campusId: string; groupIds?: string[] },
  ): boolean;
};
export interface ResourceStore {
  find(id: string): Promise<Resource | null>;
  list(filter: ResourcesFilter): Promise<Resource[]>;
  save(input: ResourceInput, id?: string): Promise<Resource>;
  archive(id: string, time: Date): Promise<Resource>;
  validate(input: ResourceInput): Promise<boolean>;
  hasActiveBookings(id: string, at: Date): Promise<boolean>;
  conflicts(
    resourceId: string,
    period: BookingPeriod,
    excludeId?: string,
  ): Promise<BookingPeriod[]>;
  validateEvent(eventId: string, campusId: string): Promise<boolean>;
  createBooking(
    input: BookingPeriod & {
      eventId?: string;
      resourceId: string;
      requestedById: string;
      status: BookingView["status"];
    },
  ): Promise<Booking>;
  loadBooking(id: string): Promise<(Booking & { resource: Resource }) | null>;
  listBookings(
    ids: string[],
    period: BookingPeriod,
    filter: BookingListFilter,
  ): Promise<Booking[]>;
  recordDecision(
    id: string,
    decision: BookingDecision,
    personId: string,
  ): Promise<Booking>;
  notify(booking: Booking, resource: Resource): Promise<void>;
}

const missing = () =>
  new UseCaseError("not_found", "Ressource oder Buchung wurde nicht gefunden.");
const forbidden = () =>
  new UseCaseError("forbidden", "Für diese Aktion fehlt die Berechtigung.");
const target = (item: Pick<Resource, "campusId" | "approvalGroupId">) => ({
  campusId: item.campusId,
  groupIds: item.approvalGroupId ? [item.approvalGroupId] : undefined,
});
function view(actor: ResourceActor, resource: Resource): ResourceView {
  return {
    ...resource,
    archivedAt: resource.archivedAt?.toISOString() ?? null,
    canManage: actor.can("resource.manage", target(resource)),
    canBook: actor.can("resource.book", target(resource)),
    canApprove: actor.can("resource.approve", target(resource)),
  };
}
export function bookingView(booking: Booking, showEvent = true): BookingView {
  return {
    id: booking.id,
    resourceId: booking.resourceId,
    eventId: showEvent ? booking.eventId : null,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    status: booking.status,
    reason: booking.reason,
  };
}
function writable(
  actor: ResourceActor,
  right: ResourceRight,
  resource: Pick<Resource, "campusId" | "approvalGroupId">,
) {
  if (actor.simulation || !actor.can(right, target(resource)))
    throw forbidden();
}
async function loaded(store: ResourceStore, id: string) {
  const resource = await store.find(id);
  if (!resource) throw missing();
  return resource;
}
export async function saveResource(
  store: ResourceStore,
  actor: ResourceActor,
  input: ResourceInput,
  id?: string,
) {
  if (id) {
    const current = await loaded(store, id);
    writable(actor, "resource.manage", current);
    if (current.archivedAt) throw missing();
    if (
      current.campusId !== input.campusId &&
      (await store.hasActiveBookings(id, new Date()))
    )
      throw new UseCaseError(
        "conflict",
        "Eine Ressource mit künftigen Buchungen kann den Standort nicht wechseln.",
      );
  }
  writable(actor, "resource.manage", input);
  if (
    (input.mode === "APPROVAL") !== !!input.approvalGroupId ||
    (input.venueId && input.kind !== "ROOM")
  )
    throw new UseCaseError(
      "invalid",
      "Wähle die freigebende Gruppe beziehungsweise einen Raum.",
    );
  if (!(await store.validate(input))) throw missing();
  return view(actor, await store.save(input, id));
}
export async function archiveResource(
  store: ResourceStore,
  actor: ResourceActor,
  id: string,
  now: Date,
) {
  const old = await loaded(store, id);
  writable(actor, "resource.manage", old);
  if (old.archivedAt) return view(actor, old);
  if (await store.hasActiveBookings(id, now))
    throw new UseCaseError(
      "conflict",
      "Für diese Ressource gibt es offene oder künftige Buchungen.",
    );
  return view(actor, await store.archive(id, now));
}
export async function listResources(
  store: ResourceStore,
  actor: ResourceActor,
  filter: ResourcesFilter,
) {
  return (await store.list(filter))
    .filter((resource) =>
      actor.can(`resource.${filter.purpose ?? "read"}`, target(resource)),
    )
    .map((resource) => view(actor, resource));
}
export async function listResourceBookings(
  store: ResourceStore,
  actor: ResourceActor,
  filter: BookingListFilter,
) {
  const period = bookingPeriod(filter);
  if (+period.endsAt - +period.startsAt > 93 * 86400000)
    throw new UseCaseError(
      "invalid",
      "Wähle einen Zeitraum von höchstens 93 Tagen.",
    );
  const approverView = filter.approvals === "true";
  const resources = (
    await store.list({ campusId: filter.campusId, kind: filter.kind })
  ).filter(
    (resource) =>
      (!filter.resourceId || filter.resourceId === resource.id) &&
      actor.can(
        approverView ? "resource.approve" : "resource.read",
        target(resource),
      ),
  );
  const names = new Map(resources.map(({ id, name }) => [id, name]));
  return (await store.listBookings([...names.keys()], period, filter)).map(
    (booking) => ({
      ...bookingView(booking, false),
      resourceName: names.get(booking.resourceId),
      reason:
        approverView || booking.requestedById === actor.personId
          ? booking.reason
          : null,
    }),
  );
}
async function available(
  store: ResourceStore,
  actor: ResourceActor,
  input: BookingInput,
  write: boolean,
) {
  const resource = await loaded(store, input.resourceId);
  if (
    !actor.can("resource.book", target(resource)) ||
    (write && actor.simulation)
  )
    throw forbidden();
  if (resource.archivedAt) throw missing();
  if (
    input.eventId &&
    !(await store.validateEvent(input.eventId, resource.campusId))
  )
    throw missing();
  const period = bookingPeriod(input);
  return {
    resource,
    period,
    overlaps: await store.conflicts(resource.id, period),
  };
}
export async function checkAvailability(
  store: ResourceStore,
  actor: ResourceActor,
  input: BookingInput,
) {
  const { overlaps } = await available(store, actor, input, false);
  return {
    conflicts: overlaps.map(({ startsAt, endsAt }) => ({
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    })),
  };
}
export async function bookResource(
  store: ResourceStore,
  actor: ResourceActor,
  input: BookingInput,
) {
  const { period, resource, overlaps } = await available(
    store,
    actor,
    input,
    true,
  );
  return bookingView(
    await store.createBooking({
      ...period,
      resourceId: input.resourceId,
      eventId: input.eventId,
      requestedById: actor.personId,
      status: bookingStatus(resource.mode, overlaps.length > 0),
    }),
  );
}
export async function decideBooking(
  store: ResourceStore,
  actor: ResourceActor,
  id: string,
  decision: BookingDecision,
) {
  const booking = await store.loadBooking(id);
  if (!booking) throw missing();
  writable(actor, "resource.approve", booking.resource);
  const overlaps =
    decision.status === "CONFIRMED"
      ? await store.conflicts(booking.resourceId, booking, id)
      : [];
  if (
    !bookingDecision(
      booking.status,
      decision.status,
      overlaps.length > 0,
      decision.reason ?? "",
    )
  )
    return bookingView(booking, false);
  const updated = await store.recordDecision(id, decision, actor.personId);
  await store.notify(updated, booking.resource);
  return bookingView(updated, false);
}

export interface ResourceUseCases {
  options(actor: AccountActor): Promise<ResourceOptions>;
  save(
    actor: AccountActor,
    input: ResourceInput,
    id?: string,
  ): Promise<ResourceView>;
  archive(actor: AccountActor, id: string): Promise<ResourceView>;
  list(actor: AccountActor, filter: ResourcesFilter): Promise<ResourceView[]>;
  bookings(
    actor: AccountActor,
    filter: BookingListFilter,
  ): Promise<BookingView[]>;
  check(
    actor: AccountActor,
    input: BookingInput,
  ): ReturnType<typeof checkAvailability>;
  book(actor: AccountActor, input: BookingInput): Promise<BookingView>;
  decide(
    actor: AccountActor,
    id: string,
    decision: BookingDecision,
  ): Promise<BookingView>;
}

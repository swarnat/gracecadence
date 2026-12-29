import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  AvailabilityInput,
  BookingDecision,
  BookingInput,
  BookingListFilter,
  BookingView,
  ResourceInput,
  ResourceView,
  ResourcesFilter,
} from "@gemeinde/contracts/resources";
import {
  assertWritable,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import {
  bookingDecision,
  bookingListPeriod,
  bookingPeriod,
  bookingStatus,
} from "../domain/booking.js";
import {
  fullOccasion,
  visibleOccasion,
  type BookingOccasion,
  type OccasionSource,
} from "./occasion.js";

export type Resource = ResourceInput & { id: string; archivedAt: Date | null };
export type Booking = Omit<
  BookingView,
  "startsAt" | "endsAt" | "series" | "occasion" | "requestedBy"
> &
  OccasionSource & {
    startsAt: Date;
    endsAt: Date;
    /** Series of the meeting or event that needs the booking. */
    seriesId: string | null;
    decidedAt: Date | null;
  };
export type BookingPeriod = Pick<Booking, "startsAt" | "endsAt">;
export type ResourceRight =
  "resource.read" | "resource.manage" | "resource.approve" | "resource.book";
const resourceManage: ResourceRight = "resource.manage";
export const resourceApprove: ResourceRight = "resource.approve";
export type ResourceActor = Pick<AccountActor, "personId" | "simulation"> & {
  can(
    right: ResourceRight,
    target: { campusId: string; groupIds?: string[] },
  ): boolean;
  /** Whether the calendar or the group shows the occasion to the actor. */
  seesOccasion(occasion: BookingOccasion): boolean;
};
export interface ResourceStore {
  find(id: string): Promise<Resource | null>;
  list(filter: ResourcesFilter): Promise<Resource[]>;
  save(input: ResourceInput, id?: string): Promise<Resource>;
  archive(id: string, time: Date): Promise<Resource>;
  validate(input: ResourceInput): Promise<boolean>;
  hasActiveBookings(id: string, at: Date): Promise<boolean>;
  /**
   * Waits until no other transaction confirms bookings of the resource and
   * keeps others out until this one ends. Without it, overlapping
   * confirmations block each other until the database detects a deadlock.
   */
  lockBookings(resourceId: string): Promise<void>;
  conflicts(
    resourceId: string,
    period: BookingPeriod,
    excludeId?: string,
  ): Promise<BookingPeriod[]>;
  validateEvent(eventId: string, campusId: string): Promise<boolean>;
  createBooking(
    input: BookingPeriod & {
      eventId?: string;
      purpose?: string;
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
  /** Open requests of the series that end after the time, by start. */
  openSeriesRequests(
    resourceIds: string[],
    seriesIds: string[],
    after: Date,
  ): Promise<Booking[]>;
  notify(booking: Booking, resource: Resource): Promise<void>;
  /** Tells each requester once about the decided bookings of a series. */
  notifySeries(bookings: Booking[], resource: Resource): Promise<void>;
}

export const resourceMissing = "Ressource oder Buchung wurde nicht gefunden.";
const target = (item: Pick<Resource, "campusId" | "approvalGroupId">) => ({
  campusId: item.campusId,
  groupIds: item.approvalGroupId ? [item.approvalGroupId] : undefined,
});
function view(actor: ResourceActor, resource: Resource): ResourceView {
  return {
    ...resource,
    archivedAt: resource.archivedAt?.toISOString() ?? null,
    canManage: actor.can(resourceManage, target(resource)),
    canBook: actor.can("resource.book", target(resource)),
    canApprove: actor.can(resourceApprove, target(resource)),
  };
}
function bookingView(
  booking: Booking,
  showEvent = true,
  occasion = fullOccasion(booking),
): BookingView {
  return {
    id: booking.id,
    resourceId: booking.resourceId,
    eventId: showEvent ? booking.eventId : null,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    status: booking.status,
    reason: booking.reason,
    ...occasion,
  };
}
export function requireWritable(
  actor: ResourceActor,
  right: ResourceRight,
  resource: Pick<Resource, "campusId" | "approvalGroupId">,
) {
  assertWritable(actor);
  requireAllowed(actor.can(right, target(resource)));
}
async function loaded(store: ResourceStore, id: string) {
  return requireFound(await store.find(id), resourceMissing);
}
export async function saveResource(
  store: ResourceStore,
  actor: ResourceActor,
  input: ResourceInput,
  { id, now }: { id?: string; now: Date },
) {
  if (id) {
    const current = await loaded(store, id);
    requireWritable(actor, resourceManage, current);
    if (current.archivedAt) throw UseCaseError.notFound(resourceMissing);
    if (
      current.campusId !== input.campusId &&
      (await store.hasActiveBookings(id, now))
    )
      throw UseCaseError.conflict(
        "Eine Ressource mit künftigen Buchungen kann den Standort nicht wechseln.",
      );
  }
  requireWritable(actor, resourceManage, input);
  if (
    (input.mode === "APPROVAL") !== !!input.approvalGroupId ||
    (input.venueId && input.kind !== "ROOM")
  )
    throw UseCaseError.invalid(
      "Wähle die freigebende Gruppe beziehungsweise einen Raum.",
    );
  if (!(await store.validate(input)))
    throw UseCaseError.notFound(resourceMissing);
  return view(actor, await store.save(input, id));
}
export async function archiveResource(
  store: ResourceStore,
  actor: ResourceActor,
  id: string,
  now: Date,
) {
  const old = await loaded(store, id);
  requireWritable(actor, resourceManage, old);
  if (old.archivedAt) return view(actor, old);
  if (await store.hasActiveBookings(id, now))
    throw UseCaseError.conflict(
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
/** Whether the actor decides about bookings of the resource or manages it. */
const isResponsible = (actor: ResourceActor, resource: Resource) =>
  actor.can(resourceApprove, target(resource)) ||
  actor.can(resourceManage, target(resource));

/** Finds out how many open requests of its series a booking stands for. */
async function openSeries(
  store: ResourceStore,
  bookings: readonly Booking[],
  now: Date,
) {
  const inSeries = bookings.filter(({ seriesId }) => seriesId);
  const requests = inSeries.length
    ? await store.openSeriesRequests(
        [...new Set(inSeries.map(({ resourceId }) => resourceId))],
        [...new Set(inSeries.flatMap(({ seriesId }) => seriesId ?? []))],
        now,
      )
    : [];
  return ({ id, seriesId, resourceId }: Booking) => {
    const open = requests.filter(
      (item) => item.seriesId === seriesId && item.resourceId === resourceId,
    );
    const last = open.at(-1);
    // A past request is not among them and can only be decided on its own.
    return last && open.some((item) => item.id === id)
      ? { requests: open.length, until: last.endsAt.toISOString() }
      : null;
  };
}
export async function listResourceBookings(
  store: ResourceStore,
  actor: ResourceActor,
  { filter, now }: { filter: BookingListFilter; now: Date },
) {
  const period = bookingListPeriod(filter);
  const approverView = filter.approvals === "true";
  const resources = (
    await store.list({ campusId: filter.campusId, kind: filter.kind })
  ).filter(
    (resource) =>
      (!filter.resourceId || filter.resourceId === resource.id) &&
      actor.can(
        approverView ? resourceApprove : "resource.read",
        target(resource),
      ),
  );
  const byId = new Map(
    resources.map((resource) => [
      resource.id,
      { name: resource.name, responsible: isResponsible(actor, resource) },
    ]),
  );
  const bookings = await store.listBookings([...byId.keys()], period, filter);
  const seriesOf = approverView
    ? await openSeries(store, bookings, now)
    : undefined;
  return bookings.map((booking) => ({
    ...bookingView(
      booking,
      false,
      visibleOccasion(booking, {
        personId: actor.personId,
        responsible: !!byId.get(booking.resourceId)?.responsible,
        seesOccasion: (occasion) => actor.seesOccasion(occasion),
      }),
    ),
    series: seriesOf?.(booking),
    resourceName: byId.get(booking.resourceId)?.name,
    reason:
      approverView || booking.requestedById === actor.personId
        ? booking.reason
        : null,
  }));
}
async function available(
  store: ResourceStore,
  actor: ResourceActor,
  input: AvailabilityInput,
  write: boolean,
) {
  const resource = await loaded(store, input.resourceId);
  requireAllowed(actor.can("resource.book", target(resource)));
  if (write) assertWritable(actor);
  if (resource.archivedAt) throw UseCaseError.notFound(resourceMissing);
  if (
    input.eventId &&
    !(await store.validateEvent(input.eventId, resource.campusId))
  )
    throw UseCaseError.notFound(resourceMissing);
  const period = bookingPeriod(input);
  if (write) await store.lockBookings(resource.id);
  return {
    resource,
    period,
    overlaps: await store.conflicts(resource.id, period),
  };
}
export async function checkAvailability(
  store: ResourceStore,
  actor: ResourceActor,
  input: AvailabilityInput,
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
  if (!input.eventId === !input.purpose)
    throw UseCaseError.invalid("Gib an, wofür du die Ressource buchst.");
  return bookingView(
    await store.createBooking({
      ...period,
      resourceId: input.resourceId,
      eventId: input.eventId,
      purpose: input.purpose,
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
  const booking = requireFound(await store.loadBooking(id), resourceMissing);
  requireWritable(actor, resourceApprove, booking.resource);
  const confirms = decision.status === "CONFIRMED";
  if (confirms) await store.lockBookings(booking.resourceId);
  const overlaps = confirms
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

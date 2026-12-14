import {
  eventGroupColorOptions,
  eventGroupCommand,
  venueCommand,
  type EventGroupColor,
  type EventGroupCommand,
  type EventGroupInput,
  type VenueCommand,
  type VenueInput,
} from "@gemeinde/contracts/events";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";

type Campus = { campusId: string };
type CatalogActor = { simulation: boolean; canManage(campus: Campus): boolean };
type CatalogPort<Transaction> = {
  inTransaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T>;
  now(): Date;
};

type CampusAccess = { campusExists(id: string): Promise<boolean> };

export interface EventGroupTransaction<
  Group extends Campus,
> extends CampusAccess {
  find(id: string): Promise<Group | null>;
  create(input: EventGroupInput & { color: EventGroupColor }): Promise<Group>;
  update(id: string, input: EventGroupInput): Promise<Group>;
  setArchivedAt(id: string, at: Date | null): Promise<Group>;
  usedColors(campusId: string): Promise<EventGroupColor[]>;
  hasEvents(id: string, activeOnly: boolean): Promise<boolean>;
}

export interface VenueTransaction<Venue extends Campus> extends CampusAccess {
  find(id: string): Promise<Venue | null>;
  create(input: VenueInput): Promise<Venue>;
  update(id: string, input: VenueInput): Promise<Venue>;
  hasAppointments(id: string): Promise<boolean>;
}

async function requireCampus(tx: CampusAccess, campusId: string) {
  if (!(await tx.campusExists(campusId))) throw UseCaseError.notFound();
}

function nextColor(colors: EventGroupColor[]) {
  const used = new Set(colors);
  return (
    eventGroupColorOptions.find((color) => !used.has(color)) ??
    eventGroupColorOptions[colors.length % eventGroupColorOptions.length] ??
    eventGroupColorOptions[0]
  );
}

export async function changeEventGroup<Group extends Campus>(
  command: EventGroupCommand,
  actor: CatalogActor,
  port: CatalogPort<EventGroupTransaction<Group>>,
) {
  assertWritable(actor);
  const request = parseInput(eventGroupCommand, command);
  return port.inTransaction(async (tx) => {
    switch (request.name) {
      case "event-groups.create.v1": {
        requireAllowed(actor.canManage(request.input));
        await requireCampus(tx, request.input.campusId);
        const color =
          request.input.color ??
          nextColor(await tx.usedColors(request.input.campusId));
        return tx.create({ ...request.input, color });
      }
      case "event-groups.update.v1": {
        const { eventGroupId, input } = request;
        const previous = requireFound(await tx.find(eventGroupId));
        requireAllowed(actor.canManage(previous));
        requireAllowed(actor.canManage(input));
        await requireCampus(tx, input.campusId);
        if (
          previous.campusId !== input.campusId &&
          (await tx.hasEvents(eventGroupId, false))
        )
          throw UseCaseError.conflict(
            "Der Standort einer verwendeten Eventgruppe kann nicht geändert werden.",
          );
        return tx.update(eventGroupId, input);
      }
      case "event-groups.archive.v1":
      case "event-groups.restore.v1": {
        const { eventGroupId } = request;
        requireAllowed(
          actor.canManage(requireFound(await tx.find(eventGroupId))),
        );
        const archive = request.name === "event-groups.archive.v1";
        if (archive && (await tx.hasEvents(eventGroupId, true)))
          throw UseCaseError.conflict(
            "Die Eventgruppe enthält noch aktive Events.",
          );
        return tx.setArchivedAt(eventGroupId, archive ? port.now() : null);
      }
    }
  });
}

export async function changeVenue<Venue extends Campus>(
  command: VenueCommand,
  actor: CatalogActor,
  port: Omit<CatalogPort<VenueTransaction<Venue>>, "now">,
) {
  assertWritable(actor);
  const request = parseInput(venueCommand, command);
  const { input } = request;
  if (!input.room && !input.address)
    throw UseCaseError.invalid("Gib einen Raum oder eine Adresse an.");
  return port.inTransaction(async (tx) => {
    if (request.name === "venues.update.v1") {
      const { venueId } = request;
      const previous = requireFound(await tx.find(venueId));
      requireAllowed(actor.canManage(previous));
      if (
        previous.campusId !== input.campusId &&
        (await tx.hasAppointments(venueId))
      )
        throw UseCaseError.conflict(
          "Der Standort eines verwendeten Ortes kann nicht geändert werden.",
        );
      requireAllowed(actor.canManage(input));
      await requireCampus(tx, input.campusId);
      return tx.update(venueId, input);
    }
    requireAllowed(actor.canManage(input));
    await requireCampus(tx, input.campusId);
    return tx.create(input);
  });
}

import type { Venue } from "@prisma/client";
import type {
  EventGroupCommand,
  VenueCommand,
} from "@gemeinde/contracts/events";
import type { Actor } from "./access";
import type { serializeEventGroup } from "./event-view";

export const PLANNING_CATALOG_COMMANDS = Symbol("planning catalog commands");

export interface PlanningCatalogCommands {
  changeEventGroup(
    actor: Actor,
    command: EventGroupCommand,
  ): Promise<ReturnType<typeof serializeEventGroup>>;
  changeVenue(actor: Actor, command: VenueCommand): Promise<Venue>;
}

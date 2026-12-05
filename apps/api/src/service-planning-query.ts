import type {
  Appointment,
  PositionState,
  Prisma,
  ServiceCategory,
  Venue,
} from "@prisma/client";
import type { Actor } from "./access";
import type { personLabel } from "./primitives";

export type PersonalServiceView = {
  id: string;
  positionId: string;
  state: PositionState;
  canRespond: boolean;
  canSwap: boolean;
  event: {
    appointment: Appointment & { venue: Venue };
    eventGroup: { id: string; name: string };
    title: string;
  };
  serviceName: string;
  number: number;
};

export const SERVICE_PLANNING_QUERIES = Symbol("service planning queries");
export interface ServicePlanningQueries {
  listCategories(actor: Actor): Promise<ServiceCategory[]>;
  listServices(
    actor: Actor,
    eventId?: string,
  ): Promise<Prisma.ServiceGetPayload<{ include: { category: true } }>[]>;
  candidates(
    actor: Actor,
    positionId: string,
  ): Promise<(ReturnType<typeof personLabel> & { hasOverlap: boolean })[]>;
  mine(actor: Actor): Promise<PersonalServiceView[]>;
  previewLink(token: string): Promise<PersonalServiceView>;
}

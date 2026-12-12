import type { ServicePlanningQuery } from "@gemeinde/contracts/service-planning";
import { requireAllowed, UseCaseError } from "@gemeinde/foundation";

type Query<Name extends ServicePlanningQuery["name"]> = Extract<
  ServicePlanningQuery,
  { name: Name }
>;

export async function listSelectableServices<Service>(
  query: Query<"services.list-selectable.v1">,
  port: {
    loadEvent(
      eventId: string,
    ): Promise<{ campusId: string; canAssign: boolean } | null>;
    listForCampus(campusId: string): Promise<Service[]>;
    listManageable(): Promise<Service[]>;
  },
) {
  if (!query.eventId) return port.listManageable();
  const event = await port.loadEvent(query.eventId);
  if (!event) throw UseCaseError.notFound();
  requireAllowed(event.canAssign);
  return port.listForCampus(event.campusId);
}

export async function listAssignmentCandidates<
  Position extends {
    canAssign: boolean;
    state: string;
    startsAt: Date;
  },
  Person,
>(
  query: Query<"service-assignments.list-candidates.v1">,
  port: {
    load(id: string): Promise<Position | null>;
    list(position: Position): Promise<Person[]>;
    now(): Date;
  },
) {
  const position = await port.load(query.positionId);
  if (!position) throw UseCaseError.notFound();
  requireAllowed(position.canAssign);
  if (position.state !== "OPEN" || position.startsAt <= port.now()) return [];
  return port.list(position);
}

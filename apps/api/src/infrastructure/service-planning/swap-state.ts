import type {
  SwapActor,
  SwapPerson,
  SwapState,
} from "@gemeinde/backend/service-planning";
import type { SwapView } from "@gemeinde/contracts/service-planning";
import type { Prisma } from "@prisma/client";
import { principal, type Actor } from "../../access";
import { eventScheduleInclude, eventTarget } from "../../event-view";
import type { findAssignablePosition } from "../../service-planning-store";

export const openSwapStates = ["OFFERED", "AWAITING_APPROVAL"] as const;
export const swapInclude = {
  position: {
    include: {
      service: { select: { name: true } },
      event: { include: eventScheduleInclude },
    },
  },
  sourceAttempt: true,
} as const;
export type SwapRow = Prisma.SwapRequestGetPayload<{
  include: typeof swapInclude;
}>;
export type Swap = SwapState & { row: SwapRow };
type PositionRow = NonNullable<
  Awaited<ReturnType<typeof findAssignablePosition>>
>;

export const facts = (
  position: Pick<PositionRow, "state" | "archivedAt" | "event">,
  attempt: { state: string; supersededAt: Date | null },
) => ({
  attemptState: attempt.state,
  superseded: !!attempt.supersededAt,
  positionState: position.state,
  archived: !!(
    position.archivedAt ||
    position.event.archivedAt ||
    position.event.eventGroup.archivedAt ||
    position.event.appointment.archivedAt
  ),
  startsAt: position.event.appointment.startsAt,
});
export const swapState = (row: SwapRow): Swap => ({
  id: row.id,
  status: row.status,
  positionId: row.positionId,
  offeredById: row.offeredById,
  replacementId: row.replacementId,
  needsApproval: row.needsApproval,
  expiresAt: row.expiresAt,
  sourceAttemptId: row.sourceAttemptId,
  target: eventTarget(row.position.event),
  facts: facts(row.position, row.sourceAttempt),
  row,
});
export function view({ row }: Swap, canRespond = false): SwapView {
  const { service, event } = row.position;
  return {
    id: row.id,
    status: row.status,
    positionId: row.positionId,
    serviceName: service.name,
    eventTitle: event.appointment.title,
    startsAt: event.appointment.startsAt.toISOString(),
    canRespond,
  };
}
export const swapActor = (actor: Actor): SwapActor => ({
  ...principal(actor),
  personId: actor.personId,
});

export type Candidate = SwapPerson & { firstName: string; lastName: string };
export const positionInclude = {
  service: { select: { name: true } },
  event: { include: eventScheduleInclude },
} as const;

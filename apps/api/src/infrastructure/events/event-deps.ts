import type { EventTemplateEffects } from "@gemeinde/contracts/events";
import type { AgendaChangeTasks } from "@gemeinde/contracts/agenda";
import type { EventResourceBookings } from "@gemeinde/contracts/resources";
import type { AssignmentChangePreview } from "@gemeinde/contracts/service-planning";
import type { Prisma } from "@prisma/client";
import type { Actor } from "../../access";
import type { PersonalServiceUpdates } from "../../personal-service-updates";
import type { EventAssignmentReconciliation } from "../../service-planning-command";
import type { WriteDeps } from "../write-transaction";
import { eventTransaction } from "./event-transaction";
import type { QueueScheduleNotice } from "./schedule-notice";
import { seriesStore, type SeriesEffects } from "./series";

/** Everything the event commands work with. */
export interface EventDeps extends WriteDeps {
  readonly updates: PersonalServiceUpdates;
  readonly reconcileAssignments: EventAssignmentReconciliation;
  readonly bookings: EventResourceBookings;
  readonly templates: EventTemplateEffects;
  readonly tasks: AgendaChangeTasks;
  readonly assignmentPreview: AssignmentChangePreview;
  readonly queueScheduleNotice: QueueScheduleNotice;
}

export const eventTransactionFor = (
  deps: EventDeps,
  tx: Prisma.TransactionClient,
  actor: Actor,
) => eventTransaction(tx, { ...deps, requestedById: actor.personId });

export const seriesStoreFor = (
  deps: EventDeps,
  tx: Prisma.TransactionClient,
  actor: Actor,
  effects?: SeriesEffects,
) =>
  seriesStore(tx, {
    bookings: deps.bookings,
    templates: deps.templates,
    requestedById: actor.personId,
    effects,
  });

/** Tells the affected people's open pages to reload after the commit. */
export function publishAfterCommit(deps: EventDeps, people: Iterable<string>) {
  deps.db.afterCommit(() => deps.updates.publish(new Set(people)));
}

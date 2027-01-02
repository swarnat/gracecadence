import { z } from "zod";
import { named } from "./administration.js";
import { eventItem, eventSummary } from "./events.js";
import { memberState } from "./groups.js";
import { personLabel } from "./people.js";
import { archiveDate, date, id, instant, name } from "./scalars.js";
import {
  preferenceName,
  serviceInput,
  swapStatus,
} from "./service-planning.js";

/**
 * Read models of the service plan. They combine events, people, groups and
 * the service catalogue, so they live apart from the command contracts in
 * service-planning.ts, which the other contract files must not depend on.
 */
export const positionState = z.enum([
  "OPEN",
  "REQUESTED",
  "ACCEPTED",
  "DECLINED",
  "SWAP_PENDING",
  "RECONFIRM_PENDING",
  "CANCELED",
]);
export type PositionState = z.infer<typeof positionState>;

export const assignmentCandidate = personLabel.extend({
  hasOverlap: z.boolean(),
  absent: z.boolean(),
  preference: preferenceName.nullable(),
  monthlyLimit: z.number().nullable(),
  acceptedLastEightWeeks: z.number(),
  aboveMonthlyLimit: z.boolean(),
});

export const service = serviceInput.extend({
  id,
  wikiPageId: id.nullable(),
  archivedAt: archiveDate,
  category: named,
});
export const attempt = z.object({
  id,
  person: personLabel,
  state: positionState,
  requestedAt: instant,
  answeredAt: archiveDate,
  remindedAt: archiveDate,
});
export const position = z.object({
  id,
  number: z.number(),
  state: positionState,
  service,
  attempts: z.array(attempt),
  swaps: z
    .object({
      id,
      status: swapStatus,
      createdAt: instant,
      decidedAt: archiveDate,
    })
    .array(),
});
export const eventDetail = eventItem.extend({ positions: z.array(position) });
/** What the page of one event shows. */
export const eventPage = eventDetail.extend({
  /** Whether the public pages show the event. */
  published: z.boolean(),
});

export const personalService = z.object({
  id,
  positionId: id,
  state: positionState,
  canRespond: z.boolean(),
  canSwap: z.boolean(),
  event: eventSummary,
  serviceName: z.string(),
  number: z.number(),
  /** Wiki page that explains the service. */
  instructions: z.object({ id, title: name }).nullable(),
});

/** Whether the person still has to answer the request for the service. */
export const awaitsAnswer = ({
  canRespond,
  state,
}: Pick<z.infer<typeof personalService>, "canRespond" | "state">) =>
  canRespond && (state === "REQUESTED" || state === "RECONFIRM_PENDING");

/** Memberships and service assignments shown on a person's page. */
export const personActivity = z.object({
  memberships: z.array(
    z.object({
      id,
      state: memberState,
      groupName: name,
      roleName: name,
      validFrom: date,
      validTo: date.nullable(),
    }),
  ),
  assignments: z.array(
    z.object({
      id,
      state: positionState,
      eventId: id.nullable(),
      title: name,
      startsAt: instant,
      serviceName: name,
      number: z.number(),
    }),
  ),
});

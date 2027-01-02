import { tally, type MetricSource } from "@gemeinde/backend/reports";
import type { Database } from "../../database";
import { dateObject } from "../../primitives";

const ofOffer = {
  select: {
    group: { select: { campusId: true } },
    roles: { select: { roleId: true, occupies: true } },
  },
} as const;

/** Counts registrations by the day they came in and by the offer's start. */
export const createRegistrationMetrics =
  (db: Database): MetricSource<"registrations"> =>
  async ({ from, until, firstDay, lastDay }) => {
    const reads = db.readClient("registrations");
    const received = await reads.registration.findMany({
      where: { bundle: { submittedAt: { gte: from, lt: until } } },
      select: {
        bundle: {
          select: { offer: { select: { group: ofOffer.select.group } } },
        },
      },
    });
    const rows = await reads.registration.findMany({
      where: {
        state: { in: ["CONFIRMED", "WAITLISTED"] },
        bundle: {
          offer: {
            startsOn: { gte: dateObject(firstDay), lte: dateObject(lastDay) },
          },
        },
      },
      select: {
        state: true,
        roleId: true,
        bundle: { select: { offer: ofOffer } },
      },
    });
    const starting = rows.map(({ state, roleId, bundle: { offer } }) => ({
      campusId: offer.group.campusId,
      waiting: state === "WAITLISTED",
      occupies: offer.roles.some(
        (role) => role.roleId === roleId && role.occupies,
      ),
    }));
    const confirmed = starting.filter(({ waiting }) => !waiting);
    return {
      registrationsReceived: tally(
        received.map(({ bundle }) => ({
          campusId: bundle.offer.group.campusId,
        })),
      ),
      registrationsConfirmed: tally(
        confirmed.filter(({ occupies }) => occupies),
      ),
      registrationsStaff: tally(confirmed.filter(({ occupies }) => !occupies)),
      registrationsWaiting: tally(starting.filter(({ waiting }) => waiting)),
    };
  };

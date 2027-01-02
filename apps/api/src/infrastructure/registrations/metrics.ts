import {
  tally,
  type FactSource,
  type MetricSource,
} from "@gemeinde/backend/reports";
import { attendanceStates, offerDay } from "@gemeinde/contracts/registrations";
import { factRules, offerAttendanceLabel } from "@gemeinde/contracts/reports";
import type { Database, DatabaseReadClient } from "../../database";
import {
  activeMemberships,
  dateLabel,
  dateObject,
  dayOf,
} from "../../primitives";

const ofOffer = {
  select: {
    groupId: true,
    startsOn: true,
    endsOn: true,
    group: { select: { campusId: true } },
    roles: { select: { roleId: true, occupies: true } },
  },
} as const;

type OfferPeriod = { groupId: string; startsOn: Date; endsOn: Date };
const placeKey = (groupId: string, personId: string) =>
  groupId + ":" + personId;

/**
 * Who takes part in the offers. A registration stays confirmed when somebody
 * leaves the group or is archived; only the membership tells who has a place.
 */
async function loadPlaces(
  reads: DatabaseReadClient,
  offers: readonly OfferPeriod[],
) {
  const places = new Set<string>();
  for (const offer of new Map(
    offers.map((row) => [row.groupId, row]),
  ).values()) {
    const day = offerDay(
      { startsOn: dateLabel(offer.startsOn), endsOn: dateLabel(offer.endsOn) },
      dayOf(),
    );
    const members = await reads.membership.findMany({
      where: {
        ...activeMemberships(day),
        groupId: offer.groupId,
        // Archiving somebody after the offer changes nothing about it.
        person: {
          OR: [{ archivedAt: null }, { archivedAt: { gt: offer.endsOn } }],
        },
      },
      select: { personId: true },
    });
    for (const { personId } of members)
      places.add(placeKey(offer.groupId, personId));
  }
  return places;
}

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
        personId: true,
        roleId: true,
        bundle: { select: { offer: ofOffer } },
      },
    });
    const places = await loadPlaces(
      reads,
      rows.map(({ bundle }) => bundle.offer),
    );
    const starting = rows.map(
      ({ state, personId, roleId, bundle: { offer } }) => ({
        placed: places.has(placeKey(offer.groupId, personId)),
        campusId: offer.group.campusId,
        waiting: state === "WAITLISTED",
        occupies: offer.roles.some(
          (role) => role.roleId === roleId && role.occupies,
        ),
      }),
    );
    const confirmed = starting.filter(
      ({ waiting, placed }) => !waiting && placed,
    );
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

/** How many took part in the offers that began in a month. */
export const createOfferAttendance =
  (db: Database): FactSource =>
  async ({ firstDay, lastDay }) => {
    const today = dayOf();
    const offers = await db.readClient("registrations").offer.findMany({
      where: {
        startsOn: {
          gte: dateObject(firstDay),
          lte: dateObject(lastDay < today ? lastDay : today),
        },
        OR: [
          { attended: { not: null } },
          { group: { state: { in: [...attendanceStates] } } },
        ],
      },
      select: { attended: true, group: { select: { campusId: true } } },
    });
    return [
      {
        key: "offerAttendance",
        section: "REGISTRATIONS",
        label: offerAttendanceLabel,
        rule: factRules.offers,
        unit: "COUNT",
        facts: offers.map(({ attended, group }) => ({
          campusId: group.campusId,
          value: attended,
        })),
      },
    ];
  };

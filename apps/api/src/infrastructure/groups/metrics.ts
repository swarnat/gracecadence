import { turnover } from "@gemeinde/backend/groups";
import { tally, type MetricSource } from "@gemeinde/backend/reports";
import type { Prisma } from "@prisma/client";
import type { Database } from "../../database";
import { activeMemberships, dateObject, dayOf } from "../../primitives";

const parishGroup = { type: { purpose: { not: "USER" } } } as const;
const ofGroup = { select: { campusId: true, typeId: true } } as const;
const placeOf = ({
  campusId,
  typeId,
}: Prisma.GroupGetPayload<typeof ofGroup>) => ({ campusId, partId: typeId });

/** Counts everybody once per group type and campus. */
export const createMemberMetrics =
  (db: Database): MetricSource<"members"> =>
  async ({ lastDay, until }) => {
    const today = dayOf();
    const rows = await db.readClient("groups").membership.findMany({
      where: {
        // The current month shows today instead of a forecast.
        ...activeMemberships(today < lastDay ? today : lastDay),
        person: {
          OR: [{ archivedAt: null }, { archivedAt: { gte: until } }],
        },
        group: { ...parishGroup, state: "ACTIVE" },
      },
      select: { personId: true, group: ofGroup },
    });
    const people = new Map(
      rows.map(({ personId, group }) => [
        JSON.stringify([personId, group.campusId, group.typeId]),
        placeOf(group),
      ]),
    );
    return { members: tally(people.values()) };
  };

/** Counts memberships that begin or end. */
export const createMembershipChangeMetrics =
  (db: Database): MetricSource<"membershipChanges"> =>
  async ({ firstDay, lastDay }) => {
    const first = dateObject(firstDay);
    const periods = await db.readClient("groups").membership.findMany({
      where: {
        archivedAt: null,
        state: "ACTIVE",
        group: parishGroup,
        // Periods that ended earlier neither count nor continue.
        OR: [{ validTo: null }, { validTo: { gte: first } }],
      },
      select: {
        personId: true,
        groupId: true,
        validFrom: true,
        validTo: true,
        group: ofGroup,
      },
    });
    const { joined, left } = turnover(periods, first, dateObject(lastDay));
    return {
      membersJoined: tally(joined.map(({ group }) => placeOf(group))),
      membersLeft: tally(left.map(({ group }) => placeOf(group))),
    };
  };

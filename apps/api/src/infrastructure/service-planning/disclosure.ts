import type { DisclosureOf, PersonData } from "@gemeinde/contracts/disclosure";
import type { Prisma } from "@prisma/client";
import type { Database, DatabaseReadClient } from "../../database";
import { dateLabel, instantLabel } from "../../primitives";

const positionSelect = {
  select: {
    service: { select: { name: true } },
    event: {
      select: { appointment: { select: { title: true, startsAt: true } } },
    },
  },
} satisfies Prisma.PositionDefaultArgs;
type Position = Prisma.PositionGetPayload<typeof positionSelect>;

const serviceOf = ({ service, event: { appointment } }: Position) => ({
  event: appointment.title,
  startsAt: appointment.startsAt.toISOString(),
  service: service.name,
});

async function servicesOf(db: DatabaseReadClient, personIds: string[]) {
  const attempts = await db.assignmentAttempt.findMany({
    where: { personId: { in: personIds } },
    select: {
      state: true,
      requestedAt: true,
      answeredAt: true,
      remindedAt: true,
      position: positionSelect,
    },
    orderBy: { requestedAt: "desc" },
  });
  return attempts.map((attempt) => ({
    ...serviceOf(attempt.position),
    state: attempt.state,
    requestedAt: attempt.requestedAt.toISOString(),
    answeredAt: instantLabel(attempt.answeredAt),
    remindedAt: instantLabel(attempt.remindedAt),
  }));
}

type SwapPart = PersonData["swaps"][number]["part"];

/** Swaps in which the people offered, took over or were asked for a service. */
async function swapsOf(
  db: DatabaseReadClient,
  personIds: string[],
): Promise<PersonData["swaps"]> {
  const theirs = { in: personIds };
  const swaps = await db.swapRequest.findMany({
    where: {
      OR: [
        { offeredById: theirs },
        { replacementId: theirs },
        { proposedPersonId: theirs },
        { offers: { some: { personId: theirs } } },
      ],
    },
    select: {
      status: true,
      createdAt: true,
      offeredById: true,
      replacementId: true,
      proposedPersonId: true,
      position: positionSelect,
      offers: { where: { personId: theirs }, select: { answer: true } },
    },
    orderBy: { createdAt: "desc" },
  });
  return swaps.flatMap((swap) => {
    const entry = (
      part: SwapPart,
      answer: PersonData["swaps"][number]["answer"] = null,
    ) => ({
      ...serviceOf(swap.position),
      part,
      swapStatus: swap.status,
      answer,
      createdAt: swap.createdAt.toISOString(),
    });
    const involved: [SwapPart, string | null][] = [
      ["OFFERED", swap.offeredById],
      ["REPLACEMENT", swap.replacementId],
      ["PROPOSED", swap.proposedPersonId],
    ];
    return [
      ...involved
        .filter(([, id]) => id && personIds.includes(id))
        .map(([part]) => entry(part)),
      // Merged duplicates may have been asked as well.
      ...swap.offers.map(({ answer }) => entry("ASKED", answer)),
    ];
  });
}

export const createServiceDisclosure =
  (
    database: Database,
  ): DisclosureOf<"services" | "swaps" | "absences" | "preferences"> =>
  async (personIds) => {
    const db = database.readClient("service-planning");
    const own = { personId: { in: personIds } };
    const services = await servicesOf(db, personIds);
    const swaps = await swapsOf(db, personIds);
    const absences = await db.absence.findMany({
      where: own,
      select: { from: true, through: true, reason: true, archivedAt: true },
      orderBy: { from: "desc" },
    });
    const preferences = await db.servicePreference.findMany({
      where: own,
      select: {
        service: { select: { name: true } },
        preference: true,
        monthlyLimit: true,
      },
    });
    return {
      services,
      swaps,
      absences: absences.map((absence) => ({
        from: dateLabel(absence.from),
        through: dateLabel(absence.through),
        reason: absence.reason,
        archivedAt: instantLabel(absence.archivedAt),
      })),
      preferences: preferences.map((row) => ({
        ...row,
        service: row.service.name,
      })),
    };
  };

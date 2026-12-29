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
    const involved: [SwapPart, boolean][] = [
      ["OFFERED", personIds.includes(swap.offeredById)],
      ["REPLACEMENT", personIds.includes(swap.replacementId ?? "")],
      ["PROPOSED", personIds.includes(swap.proposedPersonId ?? "")],
      ["ASKED", swap.offers.length > 0],
    ];
    return involved
      .filter(([, applies]) => applies)
      .map(([part]) => ({
        ...serviceOf(swap.position),
        part,
        swapStatus: swap.status,
        answer: (part === "ASKED" && swap.offers[0]?.answer) || null,
        createdAt: swap.createdAt.toISOString(),
      }));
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

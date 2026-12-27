import type { RegistrationState } from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import type { PlacedOffer } from "./assign-places.js";
import {
  approveRegistrations,
  prioritizeRegistrations,
  rejectRegistration,
  type DecisionTransaction,
} from "./decide-registrations.js";

const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const guest = uuid(1);
const today = "2027-05-31";
const offer: PlacedOffer & { group: { campusId: null } } = {
  id: uuid(2),
  startsOn: "2027-07-10",
  endsOn: "2027-07-17",
  deadline: "2027-05-01",
  capacity: 1,
  occupyingRoleIds: [guest],
  approval: "MANUAL",
  strictOrder: false,
  minAge: null,
  maxAge: null,
  description: "",
  group: { id: uuid(3), name: "Freizeit", state: "ACTIVE", campusId: null },
};
const actor = (permission = "registration.manage", simulation = false) => ({
  simulation,
  allows: (wanted: string) => wanted === permission,
});

type Row = { id: string; submission: string; state: RegistrationState };
/** One registration per name; those with the same number belong together. */
function memory(people: Record<string, [number, RegistrationState]>) {
  const names = Object.keys(people);
  const rows: Row[] = Object.values(people).map(([number, state], index) => ({
    id: uuid(100 + index),
    submission: uuid(10 + number),
    state,
  }));
  const order = [...new Set(rows.map(({ submission }) => submission))];
  const members: string[] = [];
  const told: string[] = [];
  const nameOf = (id: string) =>
    names[rows.findIndex((row) => row.id === id)] ?? "";
  const of = (submission: string) =>
    rows.filter((row) => row.submission === submission);
  const view = ({ id, state }: Row) => ({
    id,
    state,
    submittedAt: today + "T10:00:00.000Z",
    person: { id, firstName: nameOf(id), lastName: "Test" },
  });
  const set = (id: string, state: RegistrationState) => {
    for (const row of rows) if (row.id === id) row.state = state;
    return Promise.resolve();
  };
  const tx: DecisionTransaction = {
    loadMembers: () =>
      Promise.resolve(
        members.map((personId) => ({
          personId,
          roleId: guest,
          state: "ACTIVE",
        })),
      ),
    loadWaiting: () =>
      Promise.resolve(
        order.flatMap((id) => {
          const registrations = of(id)
            .filter(({ state }) => state === "WAITLISTED")
            .map((row) => ({ id: row.id, personId: row.id, roleId: guest }));
          return registrations.length
            ? [{ id, submittedById: uuid(4), registrations }]
            : [];
        }),
      ),
    confirm: (id) => set(id, "CONFIRMED"),
    enroll({ personId }) {
      members.push(personId);
      return Promise.resolve();
    },
    announcePromotion(_offer, { registrations }) {
      told.push(...registrations.map(({ id }) => nameOf(id) + " bestätigt"));
      return Promise.resolve();
    },
    loadOfferSubmission: (id) =>
      Promise.resolve(
        of(id).length ? { offer, registrations: of(id).map(view) } : null,
      ),
    loadRegistration(id) {
      const row = rows.find((item) => item.id === id);
      return Promise.resolve(
        row ? { registration: view(row), submittedById: uuid(4), offer } : null,
      );
    },
    accept: (id) => set(id, "WAITLISTED"),
    reject: (id) => set(id, "REJECTED"),
    announceRejection({ registration }) {
      told.push(registration.person.firstName + " abgelehnt");
      return Promise.resolve();
    },
    moveToFront(id) {
      order.splice(order.indexOf(id), 1);
      order.unshift(id);
      return Promise.resolve();
    },
  };
  const port = (day: string) => ({
    today: () => day,
    inTransaction: <T>(
      _of: object,
      work: (tx: DecisionTransaction) => Promise<T>,
    ) => work(tx),
  });
  const submissionId = (number: number) => uuid(10 + number);
  return {
    told,
    states: () =>
      Object.fromEntries(rows.map(({ id, state }) => [nameOf(id), state])),
    approve: (number: number, by = actor(), day = today) =>
      approveRegistrations(
        by,
        {
          name: "registrations.approve.v1",
          submissionId: submissionId(number),
        },
        port(day),
      ),
    prioritize: (number: number, by = actor()) =>
      prioritizeRegistrations(
        by,
        {
          name: "registrations.prioritize.v1",
          submissionId: submissionId(number),
        },
        port(today),
      ),
    reject: (name: string, by = actor()) =>
      rejectRegistration(
        by,
        {
          name: "registrations.reject.v1",
          registrationId: uuid(100 + names.indexOf(name)),
        },
        port(today),
      ),
  };
}

describe("approveRegistrations", () => {
  it("never gives away more places than there are", async () => {
    const store = memory({ Ada: [1, "REQUESTED"], Ben: [2, "REQUESTED"] });
    await expect(store.approve(1)).resolves.toMatchObject([
      { state: "CONFIRMED" },
    ]);
    await expect(store.approve(2)).resolves.toMatchObject([
      { state: "WAITLISTED" },
    ]);
    expect(store.told).toEqual(["Ada bestätigt"]);
  });

  it("changes nothing when repeated", async () => {
    const store = memory({ Ada: [1, "REQUESTED"] });
    await store.approve(1);
    await expect(store.approve(1)).resolves.toMatchObject([
      { state: "CONFIRMED" },
    ]);
    expect(store.told).toEqual(["Ada bestätigt"]);
  });

  it("refuses ended registrations and ended or unknown offers", async () => {
    const store = memory({ Ada: [1, "CANCELLED"], Ben: [2, "REQUESTED"] });
    await expect(store.approve(1)).rejects.toMatchObject({ code: "conflict" });
    await expect(store.approve(2, actor(), "2027-07-18")).rejects.toMatchObject(
      { code: "invalid" },
    );
    await expect(store.approve(3)).rejects.toMatchObject({
      code: "not_found",
    });
    expect(store.states()).toEqual({ Ada: "CANCELLED", Ben: "REQUESTED" });
  });
});

it("moves a waiting submission to the front", async () => {
  const store = memory({
    Ada: [1, "WAITLISTED"],
    Ben: [2, "WAITLISTED"],
    Cem: [3, "REQUESTED"],
  });
  await store.prioritize(2);
  expect(store.states()).toMatchObject({
    Ada: "WAITLISTED",
    Ben: "CONFIRMED",
  });
  await expect(store.prioritize(3)).rejects.toMatchObject({
    code: "conflict",
  });
});

describe("rejectRegistration", () => {
  it("tells the applicant once and lets the sibling move up", async () => {
    const store = memory({ Ada: [1, "WAITLISTED"], Ben: [1, "WAITLISTED"] });
    await store.reject("Ada");
    await store.reject("Ada");
    expect(store.states()).toEqual({ Ada: "REJECTED", Ben: "CONFIRMED" });
    expect(store.told).toEqual(["Ada abgelehnt", "Ben bestätigt"]);
  });

  it("keeps confirmed registrations", async () => {
    const store = memory({ Ada: [1, "CONFIRMED"] });
    await expect(store.reject("Ada")).rejects.toMatchObject({
      code: "conflict",
    });
  });
});

it("needs the right to manage and no simulation", async () => {
  const store = memory({ Ada: [1, "REQUESTED"], Ben: [2, "WAITLISTED"] });
  for (const by of [
    actor("registration.read"),
    actor("registration.manage", true),
  ])
    for (const attempt of [
      store.approve(1, by),
      store.prioritize(2, by),
      store.reject("Ada", by),
    ])
      await expect(attempt).rejects.toMatchObject({ code: "forbidden" });
  expect(store.told).toEqual([]);
});

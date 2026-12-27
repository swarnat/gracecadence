import type {
  EnteredDetails,
  GuestDetails,
  StaffGuestInput,
} from "@gemeinde/contracts/guest-registrations";
import type { RegistrationState } from "@gemeinde/contracts/registrations";
import { hours } from "@gemeinde/foundation";
import { describe, expect, it } from "vitest";
import type { OfferMember } from "./assign-places.js";
import {
  cancelGuestRegistration,
  confirmGuestRegistration,
  previewGuestRegistration,
  requestGuestRegistration,
  type GuestRequestTransaction,
  type GuestTransaction,
} from "./guest-registrations.js";
import { registerGuest } from "./register-guest.js";
import type { RegistrableOffer } from "./registrations.js";

const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const guest = uuid(1);
const offerId = uuid(2);
const requestId = uuid(3);
const token = "t".repeat(43);
const start = new Date("2027-05-31T10:00:00.000Z");
const camp: RegistrableOffer = {
  id: offerId,
  startsOn: "2027-07-10",
  endsOn: "2027-07-17",
  deadline: "2027-05-31",
  capacity: 2,
  occupyingRoleIds: [guest],
  approval: "AUTOMATIC",
  strictOrder: false,
  minAge: null,
  maxAge: null,
  description: "",
  published: true,
  group: {
    id: "camp",
    name: "Freizeit",
    campusId: null,
    state: "ACTIVE",
    type: {
      id: "type",
      name: "Freizeit",
      roles: [{ id: guest, name: "Teilnehmer" }],
    },
  },
  fields: [],
};
const entry = (firstName: string | null, birthDate: string | null = null) => ({
  person: firstName ? { firstName, lastName: "Gast" } : null,
  birthDate,
  roleId: guest,
  values: {},
});
const details = (
  entries: GuestDetails["entries"] = [entry(null), entry("Ada")],
): GuestDetails => ({
  contact: {
    firstName: "Eva",
    lastName: "Gast",
    email: "eva@example.test",
    phone: null,
  },
  entries,
});

type Row = {
  id: string;
  personId: string;
  roleId: string;
  state: RegistrationState;
  values: Record<string, string | number | boolean>;
};
function memory(change: Partial<RegistrableOffer> = {}) {
  const offer = { ...camp, ...change };
  const clock = { now: start };
  const people: { id: string; firstName: string; lastName: string }[] = [];
  const members: OfferMember[] = [];
  const mails: string[] = [];
  const actors: string[] = [];
  const submissions = new Map<
    string,
    { contact: string; actor: string | undefined; rows: Row[] }
  >();
  type Request = Parameters<GuestRequestTransaction["create"]>[0];
  let request:
    | (Omit<Request, "details"> & {
        details: EnteredDetails | null;
        submissionId: string | null;
      })
    | null = null;
  const rows = () => [...submissions.values()].flatMap(({ rows }) => rows);
  const setState = (id: string, state: RegistrationState) => {
    for (const row of rows()) if (row.id === id) row.state = state;
    return Promise.resolve();
  };
  const label = (personId: string) =>
    people.find(({ id }) => id === personId) ?? {
      id: personId,
      firstName: "?",
      lastName: "?",
    };
  const view = ({ id, personId, state }: Row) => ({
    id,
    state,
    person: label(personId),
    submittedAt: start.toISOString(),
  });
  const requests: GuestRequestTransaction = {
    loadOffer: (id) => Promise.resolve(id === offer.id ? offer : null),
    loadRequest: () => Promise.resolve(request),
    create(created) {
      request = { ...created, submissionId: null };
      return Promise.resolve();
    },
    sendLink({ email }) {
      mails.push(email);
      return Promise.resolve();
    },
  };
  const tx: GuestTransaction = {
    loadOffer: (id) => requests.loadOffer(id),
    loadGuest: () => Promise.resolve(request),
    loadApplicants: () => Promise.resolve([]),
    loadMembers: () => Promise.resolve([...members]),
    loadCurrent: () => Promise.resolve([]),
    loadSubmission(id) {
      const found = submissions.get(id);
      return Promise.resolve(
        found
          ? {
              offerId,
              submittedById: found.contact,
              registrations: found.rows.map(view),
              entries: found.rows,
            }
          : null,
      );
    },
    create({ id, submittedById }, entries) {
      submissions.set(id, {
        contact: submittedById,
        actor: actors.at(-1),
        rows: entries.map((item) => ({ ...item, id: crypto.randomUUID() })),
      });
      return Promise.resolve();
    },
    loadWaiting: () =>
      Promise.resolve(
        [...submissions].map(([id, { contact, rows }]) => ({
          id,
          submittedById: contact,
          registrations: rows.filter(({ state }) => state === "WAITLISTED"),
        })),
      ),
    confirm: (id) => setState(id, "CONFIRMED"),
    cancel: (id) => setState(id, "CANCELLED"),
    enroll({ personId, roleId }) {
      members.push({ personId, roleId, state: "ACTIVE" });
      return Promise.resolve();
    },
    withdraw({ personId }) {
      const index = members.findIndex((member) => member.personId === personId);
      members.splice(index, 1);
      return Promise.resolve();
    },
    announcePromotion: () => Promise.resolve(),
    loadRegistration(id) {
      const row = rows().find((item) => item.id === id);
      return Promise.resolve(
        row
          ? { registration: view(row), roleId: guest, submittedById: "", offer }
          : null,
      );
    },
    createGuests(created) {
      const ids = created.map(({ firstName, lastName }) => {
        const id = uuid(100 + people.length);
        people.push({ id, firstName, lastName });
        return id;
      });
      return Promise.resolve(ids);
    },
    loadByEmail: () =>
      Promise.resolve(
        rows()
          .filter(({ state }) => state !== "CANCELLED")
          .map(({ personId, state }) => ({
            ...label(personId),
            personId,
            state,
          })),
      ),
    markConfirmed(_id, submissionId) {
      if (request) request = { ...request, submissionId, details: null };
      return Promise.resolve();
    },
    newId: () => crypto.randomUUID(),
    attribute: (personId) => {
      actors.push(personId);
    },
  };
  const time = {
    now: () => clock.now,
    today: () => clock.now.toISOString().slice(0, 10),
  };
  const port = {
    ...time,
    inTransaction: <T>(work: (tx: GuestTransaction) => Promise<T>) => work(tx),
  };
  return {
    offer,
    clock,
    people,
    members,
    mails,
    actors,
    submissions,
    submit: (input: GuestDetails = details(), website = "") =>
      requestGuestRegistration(
        {
          name: "registrations.request-guest.v1",
          offerId,
          input: { ...input, id: requestId, website },
        },
        {
          ...time,
          limitAddress: () => Promise.resolve(),
          inTransaction: (work) => work(requests),
        },
      ),
    preview: () =>
      previewGuestRegistration(
        { name: "registrations.preview-guest.v1", token },
        { ...tx, ...time },
      ),
    confirm: () =>
      confirmGuestRegistration(
        { name: "registrations.confirm-guest.v1", token },
        port,
      ),
    cancel: (registrationId: string) =>
      cancelGuestRegistration(
        { name: "registrations.cancel-guest.v1", token, registrationId },
        port,
      ),
    register: (input: StaffGuestInput, right = "registration.manage") =>
      registerGuest(
        {
          simulation: false,
          allows: (permission) => permission === right,
        },
        { name: "registrations.register-guest.v1", offerId, input },
        {
          ...time,
          inTransaction: (_offerId, work) =>
            work({
              ...tx,
              loadRequest: (id) => requests.loadRequest(id),
              recordConfirmed(recorded) {
                request = recorded;
                return Promise.resolve();
              },
            }),
        },
      ),
    /** Forgets the request, as if somebody registered again. */
    reset: () => {
      request = null;
    },
  };
}
const later = (time: number) => new Date(start.getTime() + time);

describe("requestGuestRegistration", () => {
  it("creates nobody and takes no place before the confirmation", async () => {
    const store = memory();
    await store.submit();
    await store.submit();
    expect(store.mails).toEqual(["eva@example.test"]);
    expect(store.people).toEqual([]);
    expect(store.members).toEqual([]);
    await expect(store.preview()).resolves.toMatchObject({
      confirmed: false,
      people: [{ firstName: "Eva" }, { firstName: "Ada" }],
      registrations: [],
    });
    await expect(store.submit(details([entry("Ben")]))).rejects.toMatchObject({
      code: "conflict",
    });
  });

  it("answers programs that fill in the hidden field without a mail", async () => {
    const store = memory();
    await expect(store.submit(details(), "https://x")).resolves.toEqual({
      ok: true,
    });
    expect(store.mails).toEqual([]);
  });

  it("accepts only public offers that are open", async () => {
    await expect(memory({ published: false }).submit()).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(
      memory({ deadline: "2027-05-30" }).submit(),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("checks people, ages and roles", async () => {
    const aged = memory({ minAge: 8, maxAge: 12 });
    for (const wrong of [
      [entry("Ada")],
      [entry("Ada", "2010-01-01")],
      [entry(null, "2017-01-01"), entry(null, "2017-01-01")],
      [entry("Ada", "2017-01-01"), entry("ada", "2017-01-01")],
      [{ ...entry("Ada", "2017-01-01"), roleId: uuid(9) }],
    ])
      await expect(aged.submit(details(wrong))).rejects.toMatchObject({
        code: "invalid",
      });
    expect(aged.mails).toEqual([]);
    await aged.submit(details([entry("Ada", "2017-01-01")]));
    expect(aged.mails).toHaveLength(1);
  });
});

describe("confirmGuestRegistration", () => {
  it("creates the people once and gives them places", async () => {
    const store = memory();
    await store.submit();
    const confirmed = await store.confirm();
    expect(confirmed).toMatchObject({ confirmed: true, people: [] });
    expect(confirmed.registrations.map(({ state }) => state)).toEqual([
      "CONFIRMED",
      "CONFIRMED",
    ]);
    await expect(store.confirm()).resolves.toEqual(confirmed);
    expect(store.people.map(({ firstName }) => firstName)).toEqual([
      "Eva",
      "Ada",
    ]);
    expect(store.actors).toEqual([store.people[0]?.id]);
  });

  it("keeps a contact who does not take part out of the group", async () => {
    const store = memory({ approval: "MANUAL" });
    await store.submit(details([entry("Ada")]));
    const { registrations } = await store.confirm();
    expect(registrations).toMatchObject([
      { state: "REQUESTED", person: { firstName: "Ada" } },
    ]);
    expect(store.people).toHaveLength(2);
    expect(store.members).toEqual([]);
  });

  it("ends 24 hours after the request, but not with the deadline", async () => {
    const store = memory();
    await store.submit();
    store.clock.now = later(hours(24));
    await expect(store.preview()).rejects.toMatchObject({ code: "invalid" });
    await expect(store.confirm()).rejects.toMatchObject({ code: "invalid" });
    expect(store.people).toEqual([]);
    store.clock.now = later(hours(23));
    expect(store.clock.now.toISOString() > store.offer.deadline).toBe(true);
    await expect(store.confirm()).resolves.toMatchObject({ confirmed: true });
  });

  it("refuses a withdrawn offer and the same name twice", async () => {
    const store = memory({ capacity: 5 });
    await store.submit();
    store.offer.published = false;
    await expect(store.confirm()).rejects.toMatchObject({ code: "invalid" });
    store.offer.published = true;
    await store.confirm();
    store.reset();
    await store.submit(details([entry("ADA")]));
    await expect(store.confirm()).rejects.toMatchObject({ code: "conflict" });
    expect(store.people).toHaveLength(2);
  });
});

describe("cancelGuestRegistration", () => {
  it("cancels only registrations of the link within the deadline", async () => {
    const store = memory();
    await store.submit();
    const { registrations } = await store.confirm();
    const [first, second] = registrations.map(({ id }) => id);
    await expect(store.cancel(uuid(50))).rejects.toMatchObject({
      code: "not_found",
    });
    const left = await store.cancel(first ?? "");
    expect(left.registrations.map(({ state }) => state)).toEqual([
      "CANCELLED",
      "CONFIRMED",
    ]);
    expect(store.members).toHaveLength(1);
    store.clock.now = later(hours(24));
    await expect(store.preview()).resolves.toMatchObject({
      cancellable: false,
    });
    await expect(store.cancel(second ?? "")).rejects.toMatchObject({
      code: "invalid",
    });
  });
});

it("attributes the submission to the guest who confirms it", async () => {
  const store = memory();
  await store.submit();
  await store.confirm();
  const [submission] = store.submissions.values();
  expect(submission?.actor).toBe(store.people[0]?.id);
});

describe("registerGuest", () => {
  const paper = (entries?: GuestDetails["entries"]): StaffGuestInput => {
    const { contact, ...rest } = details(entries);
    return { ...rest, id: requestId, contact: { ...contact, email: null } };
  };

  it("registers unknown people without a mail and gives them a link", async () => {
    const store = memory({
      published: false,
      approval: "MANUAL",
      deadline: "2027-05-01",
    });
    const saved = await store.register(paper());
    expect(saved.map(({ state }) => state)).toEqual(["CONFIRMED", "CONFIRMED"]);
    await expect(store.register(paper())).resolves.toEqual(saved);
    expect(store.people).toHaveLength(2);
    expect(store.mails).toEqual([]);
    await expect(store.preview()).resolves.toMatchObject({ confirmed: true });
    await expect(store.register(paper([entry("Ben")]))).rejects.toMatchObject({
      code: "conflict",
    });
  });

  it("needs the right to manage and an offer that has not ended", async () => {
    await expect(
      memory().register(paper(), "registration.read"),
    ).rejects.toMatchObject({ code: "forbidden" });
    const ended = memory();
    ended.clock.now = new Date("2027-07-18T10:00:00.000Z");
    await expect(ended.register(paper())).rejects.toMatchObject({
      code: "invalid",
    });
    expect(ended.people).toEqual([]);
  });

  it("rejects a repeated call with a corrected contact or birth date", async () => {
    const store = memory();
    const input = paper([entry("Ada")]);
    await store.register(input);
    const { contact, entries } = input;
    for (const changed of [
      { contact: { ...contact, email: "neu@example.test" } },
      { contact: { ...contact, phone: "0123" } },
      { contact: { ...contact, firstName: "Eve" } },
      { entries: entries.map((e) => ({ ...e, birthDate: "2020-02-02" })) },
    ])
      await expect(
        store.register({ ...input, ...changed }),
      ).rejects.toMatchObject({ code: "conflict" });
    expect(store.people).toHaveLength(2);
    await expect(store.preview()).resolves.toMatchObject({ people: [] });
  });
});

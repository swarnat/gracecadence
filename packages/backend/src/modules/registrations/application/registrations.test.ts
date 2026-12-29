import type {
  OfferField,
  RegistrationState,
} from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import { assignChangedPlaces, type OfferMember } from "./assign-places.js";
import {
  cancelRegistration,
  type CancellationTransaction,
} from "./cancel-registration.js";
import { listOwnRegistrations } from "./own-registrations.js";
import { getRegistrationForm, registerContact } from "./register-contact.js";
import {
  submitRegistration,
  type RegistrableOffer,
  type RegistrationTransaction,
} from "./registrations.js";

const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;
const guest = uuid(1);
const staff = uuid(2);
const today = "2027-05-31";
const field: OfferField = {
  id: uuid(3),
  label: "Essen",
  kind: "CHOICE",
  required: true,
  level: 3,
  options: ["normal", "vegetarisch"],
  archived: false,
};
const camp: RegistrableOffer = {
  id: uuid(4),
  startsOn: "2027-07-10",
  endsOn: "2027-07-17",
  deadline: today,
  capacity: 1,
  occupyingRoleIds: [guest],
  approval: "AUTOMATIC",
  strictOrder: false,
  minAge: null,
  maxAge: null,
  description: "",
  published: false,
  group: {
    id: uuid(5),
    name: "Kinderfreizeit",
    campusId: null,
    state: "ACTIVE",
    type: {
      id: uuid(6),
      name: "Freizeit",
      roles: [
        { id: staff, name: "Mitarbeit" },
        { id: guest, name: "Teilnehmer" },
      ],
    },
  },
  fields: [],
};

const parent = uuid(10);
const person = (id: string, firstName: string) => ({
  id,
  firstName,
  lastName: "Test",
  birthDate: "2018-01-01",
});
const ada = person(uuid(11), "Ada");
const ben = person(uuid(12), "Ben");
const cem = person(uuid(13), "Cem");
const actor = (allowed = true, simulation = false) => ({
  personId: parent,
  simulation,
  allows: (permission: string) =>
    allowed && permission === "registration.apply",
});
const manager = {
  personId: uuid(20),
  simulation: false,
  allows: (permission: string) => permission === "registration.manage",
};

function memory(change: Partial<RegistrableOffer> = {}) {
  const offer = { ...camp, ...change };
  const people = [person(parent, "Eva"), ada, ben, cem];
  const members: OfferMember[] = [];
  /** First names per announced promotion. */
  const promoted: string[][] = [];
  const bundles: {
    id: string;
    submittedById: string;
    entries: {
      id: string;
      personId: string;
      roleId: string;
      state: RegistrationState;
      values: Record<string, string | number | boolean>;
    }[];
  }[] = [];
  const view = (bundle: (typeof bundles)[number]) =>
    bundle.entries.map(({ id, personId, state }) => ({
      id,
      state,
      submittedAt: today + "T10:00:00.000Z",
      person: people.find((item) => item.id === personId) ?? ada,
    }));
  const setState = (id: string, state: RegistrationState) => {
    for (const entry of bundles.flatMap(({ entries }) => entries))
      if (entry.id === id) entry.state = state;
    return Promise.resolve();
  };
  const tx: RegistrationTransaction & CancellationTransaction = {
    loadApplicants: (id) => Promise.resolve(id === parent ? people : []),
    loadMembers: () => Promise.resolve([...members]),
    loadOffer: (id) => Promise.resolve(id === offer.id ? offer : null),
    loadSubmission(id) {
      const bundle = bundles.find((item) => item.id === id);
      return Promise.resolve(
        bundle
          ? {
              offerId: offer.id,
              submittedById: bundle.submittedById,
              registrations: view(bundle),
              entries: bundle.entries,
            }
          : null,
      );
    },
    loadCurrent: (_offerId, personIds) =>
      Promise.resolve(
        bundles
          .flatMap(({ entries }) => entries)
          .filter(
            ({ personId, state }) =>
              personIds.includes(personId) && state !== "CANCELLED",
          ),
      ),
    loadWaiting: () =>
      Promise.resolve(
        bundles
          .map(({ id, submittedById, entries }) => ({
            id,
            submittedById,
            registrations: entries.filter(
              ({ state }) => state === "WAITLISTED",
            ),
          }))
          .filter(({ registrations }) => registrations.length),
      ),
    create({ id, submittedById }, entries) {
      bundles.push({
        id,
        submittedById,
        entries: entries.map((entry) => ({
          ...entry,
          id: crypto.randomUUID(),
        })),
      });
      return Promise.resolve();
    },
    confirm: (id) => setState(id, "CONFIRMED"),
    cancel: (id) => setState(id, "CANCELLED"),
    enroll({ personId, roleId }) {
      members.push({ personId, roleId, state: "ACTIVE" });
      return Promise.resolve();
    },
    withdraw({ personId, roleIds }) {
      const kept = members.filter(
        (member) =>
          member.personId !== personId || !roleIds.includes(member.roleId),
      );
      members.splice(0, members.length, ...kept);
      return Promise.resolve();
    },
    announcePromotion(_offer, { registrations }) {
      promoted.push(
        registrations.map(
          ({ personId }) =>
            people.find(({ id }) => id === personId)?.firstName ?? "",
        ),
      );
      return Promise.resolve();
    },
    loadRegistration(id) {
      const bundle = bundles.find(({ entries }) =>
        entries.some((entry) => entry.id === id),
      );
      const registration =
        bundle && view(bundle).find((item) => item.id === id);
      return Promise.resolve(
        registration
          ? {
              registration,
              roleId: guest,
              submittedById: bundle.submittedById,
              offer,
            }
          : null,
      );
    },
  };
  return {
    offer,
    members,
    bundles,
    promoted,
    tx,
    port: {
      today: () => today,
      inTransaction: <T>(
        _offerId: string,
        work: (tx: RegistrationTransaction) => Promise<T>,
      ) => work(tx),
    },
    states: () =>
      Object.fromEntries(
        bundles.flatMap((bundle) =>
          view(bundle).map((entry) => [entry.person.firstName, entry.state]),
        ),
      ),
  };
}

let submissions = 100;
const command = (people: { id: string }[], values = {}, id?: string) => ({
  name: "registrations.submit.v1" as const,
  input: {
    id: id ?? uuid(submissions++),
    offerId: camp.id,
    entries: people.map((item) => ({
      personId: item.id,
      roleId: guest,
      values,
    })),
  },
});

describe("submitRegistration", () => {
  it("keeps siblings waiting for one place and lets a single one pass", async () => {
    const store = memory();
    await submitRegistration(actor(), command([ada, ben]), store.port);
    expect(store.states()).toEqual({ Ada: "WAITLISTED", Ben: "WAITLISTED" });
    await submitRegistration(actor(), command([cem]), store.port);
    expect(store.states()).toEqual({
      Ada: "WAITLISTED",
      Ben: "WAITLISTED",
      Cem: "CONFIRMED",
    });
    expect(store.members).toEqual([
      { personId: cem.id, roleId: guest, state: "ACTIVE" },
    ]);
  });

  it("lets nobody pass with strict order", async () => {
    const store = memory({ strictOrder: true });
    await submitRegistration(actor(), command([ada, ben]), store.port);
    await submitRegistration(actor(), command([cem]), store.port);
    expect(store.states()).toMatchObject({ Cem: "WAITLISTED" });
  });

  it("counts participants entered by hand, but no staff", async () => {
    const store = memory();
    store.members.push({
      personId: uuid(50),
      roleId: staff,
      state: "ACTIVE",
    });
    await submitRegistration(actor(), command([ada]), store.port);
    await submitRegistration(actor(), command([ben]), store.port);
    expect(store.states()).toEqual({ Ada: "CONFIRMED", Ben: "WAITLISTED" });
  });

  it("confirms waiting people whom the staff entered in the meantime", async () => {
    const store = memory();
    await submitRegistration(actor(), command([ada, ben]), store.port);
    for (const { id: personId } of [ada, ben])
      store.members.push({ personId, roleId: guest, state: "ACTIVE" });
    await submitRegistration(actor(), command([cem]), store.port);
    expect(store.states()).toEqual({
      Ada: "CONFIRMED",
      Ben: "CONFIRMED",
      Cem: "WAITLISTED",
    });
    expect(store.members).toHaveLength(2);
  });

  it("leaves the decision to the staff with manual approval", async () => {
    const store = memory({ approval: "MANUAL" });
    await submitRegistration(actor(), command([ada]), store.port);
    expect(store.states()).toEqual({ Ada: "REQUESTED" });
    expect(store.members).toEqual([]);
  });

  it("returns the first result when a submission is repeated", async () => {
    const store = memory();
    const first = command([ada]);
    const result = await submitRegistration(actor(), first, store.port);
    expect(await submitRegistration(actor(), first, store.port)).toEqual(
      result,
    );
    expect(store.bundles).toHaveLength(1);
    await expect(
      submitRegistration(
        actor(),
        command([ben], {}, first.input.id),
        store.port,
      ),
    ).rejects.toMatchObject({ code: "conflict" });
  });

  it("rejects a repeated submission with changed answers", async () => {
    const store = memory({ fields: [field] });
    const first = command([ada], { [field.id]: "normal" });
    const { id } = first.input;
    await submitRegistration(actor(), first, store.port);
    const again = (values: object) =>
      submitRegistration(actor(), command([ada], values, id), store.port);
    await expect(again({ [field.id]: " normal " })).resolves.toHaveLength(1);
    await expect(again({ [field.id]: "vegetarisch" })).rejects.toMatchObject({
      code: "conflict",
    });
    expect(store.bundles[0]?.entries[0]?.values).toEqual({
      [field.id]: "normal",
    });
  });

  it("checks the answers", async () => {
    const store = memory({ fields: [field] });
    await expect(
      submitRegistration(actor(), command([ada]), store.port),
    ).rejects.toThrow("Pflichtfeld");
    const values = { [field.id]: "vegetarisch" };
    await submitRegistration(actor(), command([ada], values), store.port);
    expect(store.bundles[0]?.entries[0]?.values).toEqual(values);
  });

  it("rejects other people, repeated people and people who take part", async () => {
    const store = memory();
    const attempt = (people: { id: string }[]) =>
      submitRegistration(actor(), command(people), store.port);
    await expect(attempt([{ id: uuid(99) }])).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(attempt([ada, ada])).rejects.toMatchObject({
      code: "invalid",
    });
    await attempt([ada]);
    await attempt([ben]);
    await expect(attempt([ada])).rejects.toThrow("Ada ist bereits angemeldet.");
    await expect(attempt([ben])).rejects.toThrow("Ben ist bereits angemeldet.");
    expect(store.bundles).toHaveLength(2);
  });

  it("rejects closed offers, staff roles and a missing right", async () => {
    const attempt = (
      change: Partial<RegistrableOffer>,
      by = actor(),
      request = command([ada]),
    ) => submitRegistration(by, request, memory(change).port);
    const invalid = { code: "invalid" };
    const forbidden = { code: "forbidden" };
    await expect(attempt({ deadline: "2027-05-30" })).rejects.toMatchObject(
      invalid,
    );
    await expect(
      attempt({ group: { ...camp.group, state: "DRAFT" } }),
    ).rejects.toMatchObject(invalid);
    await expect(attempt({ minAge: 12 })).rejects.toMatchObject(invalid);
    await expect(attempt({ occupyingRoleIds: [staff] })).rejects.toMatchObject(
      invalid,
    );
    await expect(attempt({}, actor(false))).rejects.toMatchObject(forbidden);
    await expect(attempt({}, actor(true, true))).rejects.toMatchObject(
      forbidden,
    );
  });
});

it("opens published offers to everybody with an account", async () => {
  const stranger = actor(false);
  const store = memory({ published: true });
  await submitRegistration(stranger, command([ada]), store.port);
  expect(store.states()).toEqual({ Ada: "CONFIRMED" });
  await expect(
    submitRegistration(
      stranger,
      command([ada]),
      memory({ published: true, deadline: "2027-05-30" }).port,
    ),
  ).rejects.toMatchObject({ code: "invalid" });
});

describe("registerContact", () => {
  const register = (
    store: ReturnType<typeof memory>,
    people: { id: string }[],
    {
      by = manager,
      day = today,
      contactId = parent,
      id = uuid(submissions++),
      rights: { mayEnroll = true, seesBirthDate = true } = {},
    }: {
      by?: Parameters<typeof registerContact>[0];
      day?: string;
      contactId?: string;
      id?: string;
      rights?: { mayEnroll?: boolean; seesBirthDate?: boolean };
    } = {},
  ) =>
    registerContact(
      by,
      {
        name: "registrations.register.v1",
        offerId: camp.id,
        input: { ...command(people).input, id, contactId },
      },
      {
        today: () => day,
        inTransaction: (offerId, work) =>
          store.port.inTransaction(offerId, (tx) =>
            work({
              ...tx,
              mayEnroll: () => Promise.resolve(mayEnroll),
              seesBirthDate: () => Promise.resolve(seesBirthDate),
            }),
          ),
      },
    );

  it("needs the rights that a place in the group would give", async () => {
    const store = memory();
    await expect(
      register(store, [ada], { rights: { mayEnroll: false } }),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(store.bundles).toHaveLength(0);
  });

  it("hides birth dates behind the same answer for every age", async () => {
    const rights = { seesBirthDate: false };
    for (const minAge of [3, 60])
      await expect(
        register(memory({ minAge }), [ada], { rights }),
      ).rejects.toThrow("deren Geburtsdatum du sehen darfst");
    await register(memory(), [ada], { rights });
  });

  it("accepts after the deadline without exceeding the places", async () => {
    const store = memory({ approval: "MANUAL" });
    const day = camp.startsOn;
    await expect(register(store, [ada], { day })).resolves.toMatchObject([
      { state: "CONFIRMED" },
    ]);
    await expect(register(store, [ben], { day })).resolves.toMatchObject([
      { state: "WAITLISTED" },
    ]);
    expect(store.bundles[0]?.submittedById).toBe(parent);
    expect(store.members).toHaveLength(1);
  });

  it("returns the first result when repeated", async () => {
    const store = memory();
    const id = uuid(submissions++);
    const first = await register(store, [ada], { id });
    await expect(register(store, [ada], { id })).resolves.toEqual(first);
    await expect(register(store, [ben], { id })).rejects.toMatchObject({
      code: "conflict",
    });
  });

  it("rejects ended offers, strangers and people without the right", async () => {
    const store = memory();
    for (const [people, options, code] of [
      [[ada], { day: "2027-07-18" }, "invalid"],
      [[{ id: uuid(99) }], {}, "forbidden"],
      [[ada], { contactId: uuid(99) }, "not_found"],
      [[ada], { by: { ...manager, ...actor() } }, "forbidden"],
      [[ada], { by: { ...manager, simulation: true } }, "forbidden"],
    ] as const)
      await expect(register(store, [...people], options)).rejects.toMatchObject(
        { code },
      );
    expect(store.bundles).toEqual([]);
  });

  it("offers the family, the roles with a place and the fields", async () => {
    const { tx } = memory({ fields: [field] });
    const query = {
      name: "registrations.get-form.v1" as const,
      offerId: camp.id,
      contactId: parent,
    };
    const form = await getRegistrationForm(manager, query, tx);
    expect(form.people.map(({ firstName }) => firstName)).toEqual([
      "Eva",
      "Ada",
      "Ben",
      "Cem",
    ]);
    expect(form.people[0]).not.toHaveProperty("birthDate");
    expect(form.roles).toEqual([{ id: guest, name: "Teilnehmer" }]);
    expect(form.fields).toMatchObject([{ label: "Essen" }]);
    await expect(getRegistrationForm(actor(), query, tx)).rejects.toMatchObject(
      { code: "forbidden" },
    );
  });
});

describe("cancelRegistration", () => {
  type Store = ReturnType<typeof memory>;
  const register = async (store: Store, people: { id: string }[]) => {
    await submitRegistration(actor(), command(people), store.port);
  };
  const cancel = (
    store: Store,
    { id }: { id: string },
    {
      by = actor(),
      day = today,
    }: { by?: ReturnType<typeof actor>; day?: string } = {},
  ) =>
    cancelRegistration(
      by,
      {
        name: "registrations.cancel.v1",
        registrationId:
          store.bundles
            .flatMap(({ entries }) => entries)
            .find(({ personId }) => personId === id)?.id ?? uuid(98),
      },
      {
        today: () => day,
        inTransaction: (_id, work) => work(store.tx),
      },
    );

  it("ends the membership and moves the next one up exactly once", async () => {
    const store = memory();
    for (const child of [ada, ben, cem]) await register(store, [child]);
    expect(store.promoted).toEqual([]);
    for (let call = 0; call < 2; call += 1)
      await expect(cancel(store, ada)).resolves.toMatchObject({
        state: "CANCELLED",
      });
    expect(store.states()).toEqual({
      Ada: "CANCELLED",
      Ben: "CONFIRMED",
      Cem: "WAITLISTED",
    });
    expect(store.members).toEqual([
      { personId: ben.id, roleId: guest, state: "ACTIVE" },
    ]);
    expect(store.promoted).toEqual([["Ben"]]);
  });

  it("lets a sibling move up alone after the other one withdrew", async () => {
    const store = memory();
    await register(store, [ada, ben]);
    await cancel(store, ada);
    expect(store.states()).toEqual({ Ada: "CANCELLED", Ben: "CONFIRMED" });
    expect(store.promoted).toEqual([["Ben"]]);
  });

  it("keeps a membership as staff", async () => {
    const store = memory();
    await register(store, [ada]);
    store.members.push({ personId: ada.id, roleId: staff, state: "ACTIVE" });
    await cancel(store, ada);
    expect(store.members).toEqual([
      { personId: ada.id, roleId: staff, state: "ACTIVE" },
    ]);
  });

  it("leaves cancelling after the deadline to the staff", async () => {
    const store = memory();
    await register(store, [ada]);
    const day = "2027-06-01";
    await expect(cancel(store, ada, { day })).rejects.toThrow("Leitung");
    expect(store.states()).toEqual({ Ada: "CONFIRMED" });
    await cancel(store, ada, { day, by: manager });
    expect(store.states()).toEqual({ Ada: "CANCELLED" });
  });

  it("refuses strangers, simulations, rejected and unknown ones", async () => {
    const store = memory();
    await register(store, [ada]);
    const stranger = { ...actor(), personId: uuid(21) };
    const refused = (by: ReturnType<typeof actor>) =>
      cancel(store, ada, { by });
    const forbidden = { code: "forbidden" };
    await expect(refused(stranger)).rejects.toMatchObject(forbidden);
    await expect(refused(actor(true, true))).rejects.toMatchObject(forbidden);
    await expect(cancel(store, ben)).rejects.toMatchObject({
      code: "not_found",
    });
    for (const entry of store.bundles[0]?.entries ?? [])
      entry.state = "REJECTED";
    await expect(cancel(store, ada)).rejects.toMatchObject({
      code: "conflict",
    });
    expect(store.members).toHaveLength(1);
  });
});

describe("assignChangedPlaces", () => {
  async function freed(change: Partial<RegistrableOffer>, day = today) {
    const store = memory();
    await submitRegistration(actor(), command([ada]), store.port);
    await submitRegistration(actor(), command([ben]), store.port);
    await assignChangedPlaces(
      {
        name: "registrations.assign-places.v1",
        changed: { groupId: camp.group.id },
      },
      {
        ...store.tx,
        today: () => day,
        listChangedOffers: () => Promise.resolve([{ ...camp, ...change }]),
      },
    );
    return store.promoted;
  }

  it("moves up after more places, also when registration is over", async () => {
    expect(await freed({ capacity: 2 })).toEqual([["Ben"]]);
    expect(await freed({ capacity: 2 }, camp.endsOn)).toEqual([["Ben"]]);
    // Whoever waits is accepted, also if the staff decides about new ones.
    expect(await freed({ capacity: 2, approval: "MANUAL" })).toEqual([["Ben"]]);
  });

  it("moves nobody up without a place, inactive or too late", async () => {
    expect(await freed({})).toEqual([]);
    expect(
      await freed({ capacity: 2, group: { ...camp.group, state: "ENDED" } }),
    ).toEqual([]);
    expect(await freed({ capacity: 2 }, "2027-07-18")).toEqual([]);
  });
});

describe("listOwnRegistrations", () => {
  const list = (store: ReturnType<typeof memory>, by = actor()) =>
    listOwnRegistrations(
      by,
      { name: "registrations.list-own.v1" },
      {
        ...store.tx,
        today: () => today,
        listOffers: () => Promise.resolve([store.offer]),
        listRegistrations: async () =>
          (
            await Promise.all(
              store.bundles.map(({ id }) => store.tx.loadSubmission(id)),
            )
          ).flatMap((item) =>
            (item?.registrations ?? []).map((registration) => ({
              ...registration,
              offerId: camp.id,
            })),
          ),
      },
    );

  it("tells who may also register others", async () => {
    const own = await list(memory());
    expect(own.offers).toMatchObject([{ manageable: false }]);
    const all = await list(memory(), { ...actor(), allows: () => true });
    expect(all.offers).toMatchObject([{ manageable: true }]);
  });

  it("shows free places and only roles that take one", async () => {
    const { offers, people } = await list(memory());
    expect(offers).toMatchObject([
      {
        open: true,
        cancellable: true,
        freePlaces: 1,
        roles: [{ id: guest }],
        registrations: [],
      },
    ]);
    expect(people[0]).toEqual({
      id: parent,
      firstName: "Eva",
      lastName: "Test",
    });
  });

  it("shows other offers only with an own registration", async () => {
    const store = memory();
    expect((await list(store, actor(false))).offers).toEqual([]);
    await submitRegistration(actor(), command([ada]), store.port);
    expect((await list(store, actor(false))).offers).toMatchObject([
      { open: false, freePlaces: 0, registrations: [{ state: "CONFIRMED" }] },
    ]);
  });

  it("hides a confirmed registration after the staff took the person out", async () => {
    const store = memory();
    await submitRegistration(actor(), command([ada]), store.port);
    store.members.length = 0;
    expect((await list(store)).offers).toMatchObject([{ registrations: [] }]);
    await submitRegistration(actor(), command([ada]), store.port);
    expect((await list(store)).offers).toMatchObject([
      { registrations: [{ state: "CONFIRMED" }] },
    ]);
  });
});

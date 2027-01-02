import type {
  Offer,
  OfferGroup,
  OfferInput,
} from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import {
  createOffer,
  listOffers,
  listOfferTypes,
  publishOffer,
  recordAttendance,
  updateOffer,
  type OfferTransaction,
} from "./offers.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const ids = {
  camp: uuid(1),
  team: uuid(2),
  campus: uuid(3),
  otherCampus: uuid(4),
  participant: uuid(5),
  staff: uuid(6),
  offer: uuid(7),
};

type Loaded = NonNullable<Awaited<ReturnType<OfferTransaction["loadGroup"]>>>;
const camp: Loaded = {
  id: ids.camp,
  campusId: ids.campus,
  state: "ACTIVE",
  purpose: "OFFER",
  roleIds: [ids.participant, ids.staff],
  offer: null,
};
const input: OfferInput = {
  startsOn: "2027-07-10",
  endsOn: "2027-07-17",
  deadline: "2027-05-31",
  capacity: 30,
  occupyingRoleIds: [ids.participant],
  approval: "AUTOMATIC",
  strictOrder: false,
  minAge: 8,
  maxAge: 12,
  description: "",
};

type Scope = { groupIds?: string[]; campusId?: string | null };
const actor = (matches: (scope: Scope) => boolean, simulation = false) => ({
  simulation,
  allows: (permission: string, scope: Scope = {}) =>
    permission === "registration.manage" && matches(scope),
});
const manager = actor(() => true);
const campLeader = actor(({ groupIds }) => !!groupIds?.includes(ids.camp));
const otherCampus = actor(({ campusId }) => campusId === ids.otherCampus);

function memory(change: Partial<Loaded> = {}) {
  let group: Loaded = { ...camp, ...change };
  const saved: Offer[] = [];
  const assigned: string[] = [];
  const publications: boolean[] = [];
  function save(revision: number, terms: OfferInput) {
    const offer = {
      ...terms,
      id: ids.offer,
      revision,
      published: false,
      attended: null,
    };
    group = { ...group, offer };
    saved.push(offer);
    return Promise.resolve(offer);
  }
  const tx: OfferTransaction = {
    loadGroup: (id) => Promise.resolve(id === group.id ? group : null),
    loadGroupOfOffer: (id) =>
      Promise.resolve(id === group.offer?.id ? group : null),
    create: (_groupId, terms) => save(0, terms),
    update: (_id, terms) => save((group.offer?.revision ?? 0) + 1, terms),
    setPublished(id, published) {
      publications.push(published);
      return Promise.resolve({
        ...input,
        id,
        revision: 0,
        published,
        attended: null,
      });
    },
    recordAttendance: (id, attended) =>
      Promise.resolve({
        ...input,
        id,
        revision: 4,
        published: false,
        attended,
      }),
    assignPlaces(groupId) {
      assigned.push(groupId);
      return Promise.resolve();
    },
  };
  return {
    saved,
    assigned,
    publications,
    inTransaction: <T>(work: (tx: OfferTransaction) => Promise<T>) => work(tx),
  };
}
const create = (change: Partial<OfferInput & { groupId: string }> = {}) =>
  ({
    name: "offers.create.v1",
    input: { ...input, groupId: ids.camp, ...change },
  }) as const;
const update = (revision: number, change: Partial<OfferInput> = {}) =>
  ({
    name: "offers.update.v1",
    offerId: ids.offer,
    input: { ...input, revision, ...change },
  }) as const;
const startsOn = "2027-07-10";
const configured = { offer: { id: ids.offer, revision: 3, startsOn } };
const code = (value: string) =>
  expect.objectContaining({ code: value }) as Error;

describe("offer rights", () => {
  it("lets the leader of the group create and change its offer", async () => {
    const port = memory();
    await createOffer(campLeader, create(), port);
    await updateOffer(campLeader, update(0, { capacity: 25 }), port);
    expect(port.saved.map(({ capacity }) => capacity)).toEqual([30, 25]);
    // Other terms may leave more places for the waiting list.
    expect(port.assigned).toEqual([ids.camp]);
  });

  it("refuses other scopes and every change in a simulation", async () => {
    for (const refused of [otherCampus, actor(() => true, true)]) {
      const port = memory(configured);
      await expect(createOffer(refused, create(), port)).rejects.toThrow(
        code("forbidden"),
      );
      await expect(updateOffer(refused, update(3), port)).rejects.toThrow(
        code("forbidden"),
      );
      expect(port.saved).toEqual([]);
    }
  });

  it("lists only groups in the scope and leaves out the campus", async () => {
    const group: Omit<OfferGroup, "canRead" | "canManage" | "canPublish"> = {
      id: ids.camp,
      name: "Kinderfreizeit 2027",
      state: "ACTIVE",
      type: { id: ids.offer, name: "Freizeit" },
      roles: [],
      offer: null,
    };
    const port = {
      listGroups: () =>
        Promise.resolve([
          { ...group, campusId: ids.campus },
          { ...group, id: ids.team, campusId: ids.campus },
        ]),
    };
    const query = { name: "offers.list.v1" } as const;
    await expect(listOffers(campLeader, query, port)).resolves.toEqual([
      { ...group, canRead: true, canManage: true, canPublish: false },
    ]);
    const reader = {
      simulation: false,
      allows: (permission: string) => permission === "registration.read",
    };
    await expect(listOffers(reader, query, port)).resolves.toMatchObject([
      { canManage: false },
      { canManage: false },
    ]);
    await expect(listOffers(otherCampus, query, port)).resolves.toEqual([]);
  });
});

describe("offer publication", () => {
  const publisher = (simulation = false) => ({
    simulation,
    allows: (permission: string) => permission === "registration.publish",
  });
  const publish = (published: boolean) =>
    ({ name: "offers.publish.v1", offerId: ids.offer, published }) as const;

  it("needs its own right and no simulation", async () => {
    const port = memory(configured);
    for (const refused of [manager, publisher(true)])
      await expect(publishOffer(refused, publish(true), port)).rejects.toThrow(
        code("forbidden"),
      );
    expect(port.publications).toEqual([]);
    await publishOffer(publisher(), publish(true), port);
    expect(port.publications).toEqual([true]);
  });

  it("publishes only for active groups, but always withdraws", async () => {
    const port = memory({ ...configured, state: "DRAFT" });
    await expect(
      publishOffer(publisher(), publish(true), port),
    ).rejects.toThrow(code("invalid"));
    await publishOffer(publisher(), publish(false), port);
    expect(port.publications).toEqual([false]);
  });

  it("lists offers for people who may only publish", async () => {
    const port = {
      listGroups: () =>
        Promise.resolve([
          {
            id: ids.camp,
            name: "Freizeit",
            state: "ACTIVE" as const,
            type: { id: ids.offer, name: "Freizeit" },
            roles: [],
            offer: null,
            campusId: null,
          },
        ]),
    };
    await expect(
      listOffers(publisher(), { name: "offers.list.v1" }, port),
    ).resolves.toMatchObject([
      { canRead: false, canManage: false, canPublish: true },
    ]);
  });
});

it("lists the offer types only with the right", async () => {
  const types = [{ id: ids.team, name: "Freizeit", roles: [] }];
  const port = { listTypes: () => Promise.resolve(types) };
  const query = { name: "offer-types.list.v1" } as const;
  const list = (managesAnyOffers: boolean) =>
    listOfferTypes({ managesAnyOffers }, query, port);
  await expect(list(true)).resolves.toEqual(types);
  await expect(list(false)).rejects.toThrow(code("forbidden"));
});

describe("offer configuration", () => {
  it("needs an unarchived group with the purpose OFFER", async () => {
    await expect(
      createOffer(manager, create(), memory({ purpose: "TEAM" })),
    ).rejects.toThrow("Kategorie Angebot");
    await expect(
      createOffer(manager, create(), memory({ state: "ARCHIVED" })),
    ).rejects.toThrow("archiviert");
    await expect(
      createOffer(manager, create({ groupId: ids.team }), memory()),
    ).rejects.toThrow(code("not_found"));
  });

  it("allows one offer per group", async () => {
    await expect(
      createOffer(manager, create(), memory(configured)),
    ).rejects.toThrow(code("conflict"));
  });

  it("rejects an outdated revision and an unknown offer", async () => {
    const port = memory(configured);
    await expect(updateOffer(manager, update(2), port)).rejects.toThrow(
      code("conflict"),
    );
    await expect(updateOffer(manager, update(0), memory())).rejects.toThrow(
      code("not_found"),
    );
    expect(port.saved).toEqual([]);
  });

  it("rejects impossible numbers and terms", async () => {
    for (const change of [
      { capacity: 0 },
      { capacity: 1.5 },
      { occupyingRoleIds: [] },
      { occupyingRoleIds: [ids.campus] },
      { minAge: 13 },
      { deadline: "2027-07-18" },
    ])
      await expect(
        createOffer(manager, create(change), memory()),
      ).rejects.toThrow(code("invalid"));
  });
});

describe("recordAttendance", () => {
  const record = (attended: number | null, revision = 3) => ({
    name: "offers.record-attendance.v1" as const,
    offerId: ids.offer,
    input: { attended, revision },
  });
  const on = (today: string) => ({
    ...memory(configured),
    today: () => today,
  });

  it("takes a number from the first day on and can clear it", async () => {
    for (const attended of [0, 42, null])
      expect(
        await recordAttendance(campLeader, record(attended), on(startsOn)),
      ).toMatchObject({ attended });
    await expect(
      recordAttendance(campLeader, record(42), on("2027-07-09")),
    ).rejects.toThrow(code("invalid"));
  });

  it("needs the right, a current revision and a whole number", async () => {
    for (const [by, command, error] of [
      [otherCampus, record(1), "forbidden"],
      [manager, record(1, 2), "conflict"],
      [manager, record(-1), "invalid"],
      [manager, record(1.5), "invalid"],
    ] as const)
      await expect(recordAttendance(by, command, on(startsOn))).rejects.toThrow(
        code(error),
      );
  });
});

import { describe, expect, it } from "vitest";
import { getPublicOffer, listPublicOffers } from "./public-offers.js";
import type { RegistrableOffer } from "./registrations.js";

const id = "00000000-0000-4000-8000-000000000001";
const guest = "guest";
const camp: RegistrableOffer = {
  id,
  startsOn: "2027-07-10",
  endsOn: "2027-07-17",
  deadline: "2027-05-31",
  capacity: 2,
  occupyingRoleIds: [guest],
  approval: "AUTOMATIC",
  strictOrder: true,
  minAge: 8,
  maxAge: 12,
  description: "Eine Woche am See",
  published: true,
  group: {
    id: "camp",
    name: "Kinderfreizeit",
    campusId: "north",
    state: "ACTIVE",
    type: {
      id: "type",
      name: "Freizeit",
      roles: [
        { id: "staff", name: "Mitarbeit" },
        { id: guest, name: "Teilnehmer" },
      ],
    },
  },
  fields: [
    {
      id: "00000000-0000-4000-8000-0000000000a1",
      label: "Allergien",
      kind: "TEXT",
      level: 4,
      required: false,
      options: [],
      archived: false,
    },
  ],
};
const profile = {
  campus: { id: "00000000-0000-4000-8000-0000000000c1", name: "Nord" },
  image: null,
  contact: null,
};
const port = (change: Partial<RegistrableOffer> = {}, today = "2027-05-31") => {
  const offer = { ...camp, ...change };
  return {
    today: () => today,
    profiles: () => Promise.resolve(new Map([["camp", profile]])),
    loadMembers: () =>
      Promise.resolve([
        { personId: "ada", roleId: guest, state: "ACTIVE" as const },
        { personId: "ben", roleId: guest, state: "PENDING" as const },
      ]),
    listOffers: () => Promise.resolve([offer]),
    loadOffer: (wanted: string) =>
      Promise.resolve(wanted === id ? offer : null),
  };
};
const get = (source: ReturnType<typeof port>, offerId = id) =>
  getPublicOffer({ name: "offers.get-public.v1", offerId }, source);
const list = (source: ReturnType<typeof port>) =>
  listPublicOffers({ name: "offers.list-public.v1", filter: {} }, source);

describe("public offers", () => {
  it("shows the terms and the form, but no people or levels", async () => {
    const expected = {
      id,
      name: "Kinderfreizeit",
      type: "Freizeit",
      description: "Eine Woche am See",
      startsOn: "2027-07-10",
      endsOn: "2027-07-17",
      deadline: "2027-05-31",
      approval: "AUTOMATIC",
      minAge: 8,
      maxAge: 12,
      open: true,
      freePlaces: 1,
      ...profile,
    };
    await expect(get(port())).resolves.toEqual({
      ...expected,
      roles: [{ id: guest, name: "Teilnehmer" }],
      fields: [
        {
          id: "00000000-0000-4000-8000-0000000000a1",
          label: "Allergien",
          kind: "TEXT",
          required: false,
          options: [],
          archived: false,
        },
      ],
    });
    await expect(list(port())).resolves.toEqual([expected]);
  });

  it("stays visible after the deadline until the offer ends", async () => {
    await expect(get(port({}, "2027-07-17"))).resolves.toMatchObject({
      open: false,
    });
  });

  it("hides everything that is not public", async () => {
    for (const hidden of [
      port({ published: false }),
      port({ group: { ...camp.group, state: "DRAFT" } }),
      port({ group: { ...camp.group, state: "ENDED" } }),
      port({}, "2027-07-18"),
    ]) {
      await expect(get(hidden)).rejects.toMatchObject({ code: "not_found" });
      await expect(list(hidden)).resolves.toEqual([]);
    }
    await expect(
      get(port(), "00000000-0000-4000-8000-000000000002"),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

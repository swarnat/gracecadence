import type {
  Offer,
  OwnRegistrations,
  Registration,
} from "@gemeinde/contracts/registrations";
import { requireFixture } from "../../../../tests/fixture";
import type { apiTest } from "./api";
import type { Client } from "./http-client";

export type Camp = {
  id: string;
  name: string;
  groupId: string;
  guest: string;
  staff: string;
};
export const path = "/api/registrations";

const terms = {
  startsOn: "2037-07-10",
  endsOn: "2037-07-17",
  deadline: "2037-05-31",
  approval: "AUTOMATIC",
  strictOrder: false,
  minAge: null,
  maxAge: null,
  description: "",
};

/** Offers, families and their registrations through REST. */
export function registrationBuilders({
  office,
  login,
  person,
  group,
  member,
  grant,
  invite,
}: ReturnType<typeof apiTest>) {
  /** A group with registration; `guest` takes a place, `staff` does not. */
  async function camp(name: string, capacity: number, extra: object = {}) {
    const type = await office.add<{
      id: string;
      roles: { id: string; name: string }[];
    }>("/api/group-types", {
      name: "Typ " + name,
      purpose: "OFFER",
      roles: ["Mitarbeit", "Teilnehmer"],
    });
    const role = (wanted: string) =>
      requireFixture(type.roles.find((item) => item.name === wanted)).id;
    const { id: groupId } = await office.add("/api/groups", {
      name,
      typeId: type.id,
      state: "ACTIVE",
    });
    const guest = role("Teilnehmer");
    const { id } = await office.add<Offer>("/api/offers", {
      ...terms,
      capacity,
      ...extra,
      groupId,
      occupyingRoleIds: [guest],
    });
    return { id, name, groupId, guest, staff: role("Mitarbeit") };
  }
  const child = async (parentId: string, firstName: string, extra = {}) => {
    const created = await person(
      firstName,
      firstName.toLowerCase() + "-kind@example.test",
      extra,
    );
    await office.add(`/api/people/${created.id}/relationships`, {
      kind: "PARENT",
      targetId: parentId,
    });
    return created;
  };

  /** Signed-in parents who may register everywhere. */
  async function parents(count: number, label: string) {
    const users = await group("Eltern " + label, "USER");
    await grant(users.id, "registration.apply");
    return Promise.all(
      Array.from({ length: count }, async (_, index) => {
        const email = `${label}${index}@example.test`.toLowerCase();
        const { id } = await person(label + String(index), email);
        await member(users.id, id, requireFixture(users.roles[0]).id);
        await invite(id, email);
        return { id, session: await login(email) };
      }),
    );
  }

  const body = (offer: Camp, people: string[], values = {}) => ({
    id: crypto.randomUUID(),
    offerId: offer.id,
    entries: people.map((personId) => ({
      personId,
      roleId: offer.guest,
      values,
    })),
  });
  const submit = (by: Client, input: object) =>
    by.json<Registration[]>(path, "POST", input);
  const status = async (by: Client, input: object) =>
    (await by.call(path, "POST", input)).status;
  const own = async (by: Client, offer: Camp) =>
    (await by.json<OwnRegistrations>(path + "/own")).offers.find(
      ({ id }) => id === offer.id,
    );
  const members = async (offer: Camp) =>
    (
      await office.json<{ personId: string }[]>(
        `/api/groups/${offer.groupId}/members`,
      )
    ).map(({ personId }) => personId);

  return { camp, child, parents, body, submit, status, own, members };
}

import type {
  GroupPublicationInput,
  PublicGroup,
} from "@gemeinde/contracts/group-publication";
import { describe, expect, it } from "vitest";
import {
  getGroupPublication,
  getPublicGroup,
  listPublicGroups,
  titleImageUses,
  updateGroupPublication,
  type StoredPublication,
} from "./group-publication.js";

const groupId = "00000000-0000-4000-8000-000000000001";
const person = "00000000-0000-4000-8000-00000000000a";
const image = "00000000-0000-4000-8000-00000000000b";
const input: GroupPublicationInput = {
  revision: 0,
  published: true,
  description: "Offen für alle",
  meetingTimes: "dienstags um 19 Uhr",
  image: null,
  contact: null,
};
const actor = (...permissions: string[]) => ({
  simulation: false,
  allows: (permission: string) => permissions.includes(permission),
});
const publisher = actor("public.publish");

function setup(change: Partial<StoredPublication> = {}) {
  const saved: GroupPublicationInput[] = [];
  const group: StoredPublication = {
    id: groupId,
    campusId: null,
    purpose: "TEAM",
    state: "ACTIVE",
    publication: {
      ...input,
      published: false,
      description: "",
      meetingTimes: "",
      image: null,
      contact: null,
    },
    ...change,
  };
  const store = {
    load: (id: string) => Promise.resolve(id === groupId ? group : null),
    ownsImage: (_: string, id: string) => Promise.resolve(id === image),
    mayBeContact: (id: string) => Promise.resolve(id === person),
    save: (_: string, value: GroupPublicationInput) => {
      saved.push(value);
      return Promise.resolve();
    },
  };
  const update = (
    values: Partial<GroupPublicationInput> = {},
    by: ReturnType<typeof actor> = publisher,
  ) =>
    updateGroupPublication(
      by,
      {
        name: "groups.update-publication.v1",
        groupId,
        input: { ...input, ...values },
      },
      { inTransaction: (work) => work(store) },
    );
  return { saved, store, update };
}

describe("publishing a group", () => {
  it("needs the right of its kind", async () => {
    const team = setup();
    await expect(
      team.update({}, actor("group.edit", "registration.publish")),
    ).rejects.toMatchObject({ code: "forbidden" });
    await team.update();
    expect(team.saved).toEqual([input]);

    const offer = setup({ purpose: "OFFER" });
    const profile = { published: false, description: "", meetingTimes: "" };
    await expect(offer.update(profile)).rejects.toMatchObject({
      code: "forbidden",
    });
    await offer.update(profile, actor("registration.publish"));
    expect(offer.saved).toHaveLength(1);
  });

  it("never publishes user groups, offers and groups at rest", async () => {
    await expect(setup({ purpose: "USER" }).update()).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      setup({ purpose: "OFFER" }).update({}, actor("registration.publish")),
    ).rejects.toMatchObject({ code: "invalid" });
    const ended = setup({ state: "ENDED" });
    await expect(ended.update()).rejects.toMatchObject({ code: "invalid" });
    await ended.update({ published: false });
    expect(ended.saved).toHaveLength(1);
  });

  it("takes images of the group and people with an account only", async () => {
    const { saved, update } = setup();
    await expect(
      update({ image: { id: person, alt: "Fremd" } }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      update({ image: { id: image, alt: " " } }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      update({ contact: { personId: image, nameVisible: false } }),
    ).rejects.toMatchObject({ code: "invalid" });
    await update({
      image: { id: image, alt: "Chor" },
      contact: { personId: person, nameVisible: true },
    });
    expect(saved).toHaveLength(1);
  });

  it("rejects an outdated revision and simulated people", async () => {
    const { update } = setup();
    await expect(update({ revision: 3 })).rejects.toMatchObject({
      code: "conflict",
    });
    await expect(
      update({}, { ...publisher, simulation: true }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("shows the details to publishers only", async () => {
    const { store } = setup();
    const query = { name: "groups.get-publication.v1", groupId } as const;
    await expect(
      getGroupPublication(actor("group.read"), query, store),
    ).rejects.toMatchObject({ code: "forbidden" });
    expect(await getGroupPublication(publisher, query, store)).toMatchObject({
      published: false,
    });
  });
});

it("drops the text of a group that became an offer", async () => {
  const { store } = setup({
    purpose: "OFFER",
    publication: {
      ...input,
      description: "Alt",
      image: null,
      contact: null,
    },
  });
  const shown = await getGroupPublication(
    actor("registration.publish"),
    { name: "groups.get-publication.v1", groupId },
    store,
  );
  expect(shown).toMatchObject({ published: false, description: "" });
});

describe("public groups", () => {
  it("names the released fields only", async () => {
    const group: PublicGroup = {
      id: groupId,
      name: "Chor",
      type: "Team",
      description: "Offen für alle",
      meetingTimes: "dienstags",
      campus: null,
      image: null,
      contact: null,
    };
    const port = {
      published: ({ id }: { id?: string }) =>
        Promise.resolve(
          !id || id === groupId ? [{ ...group, members: 12 }] : [],
        ),
    };
    expect(
      await listPublicGroups(
        { name: "groups.list-public.v1", filter: {} },
        port,
      ),
    ).toEqual([group]);
    await expect(
      getPublicGroup({ name: "groups.get-public.v1", groupId: image }, port),
    ).rejects.toMatchObject({ code: "not_found" });
  });
});

it("protects a public title image from people who may not publish", () => {
  const group = {
    id: groupId,
    name: "Chor",
    campusId: null,
    purpose: "TEAM",
    visible: true,
  } as const;
  const locked = (by: ReturnType<typeof actor>, visible: boolean) =>
    titleImageUses(by, [{ ...group, visible }])[0]?.locked;
  expect(locked(actor("post.edit"), true)).toBe(true);
  expect(locked(actor("post.edit"), false)).toBe(false);
  expect(locked(publisher, true)).toBe(false);
});

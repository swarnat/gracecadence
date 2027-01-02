import type { Permission } from "@gemeinde/contracts/access";
import type {
  ContactSettingsInput,
  StaffContactInput,
} from "@gemeinde/contracts/followups";
import { describe, expect, it } from "vitest";
import { routeFor } from "../domain/routing.js";
import type { FollowUpActor } from "./capabilities.js";
import {
  getContactForm,
  getContactSettings,
  getPublicForm,
  recordContact,
  requestContact,
  updateContactSettings,
  type ContactTransaction,
} from "./contact.js";
import {
  completeFollowUp,
  createFollowUp,
  deleteFollowUp,
  postponeFollowUp,
  remindOfFollowUps,
  updateFollowUp,
  type FollowUpTransaction,
  type StoredFollowUp,
} from "./followups.js";
import { followUpSubjects, listFollowUps } from "./queries.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [id, personId, ownId, otherId, campusId, occasionId, unknownId] = [
  1, 2, 3, 4, 5, 6, 7,
].map(uuid) as [string, string, string, string, string, string, string];
const now = new Date("2027-01-06T12:00:00Z");
const today = "2027-01-06";
const target = { campusId, groupIds: [] };
const manager: readonly Permission[] = ["person.read", "followup.manage"];

/** Holds the permissions for the campus. */
const actor = (
  granted: readonly Permission[] = [],
  { simulation = false, level = 5 } = {},
): FollowUpActor => ({
  personId: ownId,
  simulation,
  allows: (permission, at, needed = 1) =>
    granted.includes(permission) &&
    needed <= level &&
    (permission === "settings.manage" || at?.campusId === campusId),
});
const stored: StoredFollowUp = {
  id,
  revision: 3,
  notices: 1,
  source: "MANUAL",
  dueOn: "2027-01-10",
  completedAt: null,
  responsibleId: otherId,
  target,
};

/** Remembers what a use case changes and whom it tells. */
function port(followUp: StoredFollowUp | null = stored, archived = false) {
  const log: unknown[] = [];
  const tx: FollowUpTransaction = {
    load: () => Promise.resolve(followUp),
    loadPerson: (person) =>
      Promise.resolve(person === personId ? { archived, target } : null),
    isAssignable: (person) => Promise.resolve(person === otherId),
    create: (input) => {
      log.push(["create", input.title]);
      return Promise.resolve({ id, notices: 1 });
    },
    change: (_, change) => {
      log.push(["change", change]);
      return Promise.resolve();
    },
    remove: () => {
      log.push(["remove"]);
      return Promise.resolve();
    },
    announce: ({ responsibleId }, version, exceptId) => {
      log.push(["announce", responsibleId, version, exceptId]);
      return Promise.resolve();
    },
  };
  return {
    log,
    now: () => now,
    today: () => today,
    inTransaction: <T>(work: (tx: FollowUpTransaction) => Promise<T>) =>
      work(tx),
  };
}
const input = {
  title: "Anrufen",
  note: "",
  dueOn: "2027-01-10",
  responsibleId: otherId,
};
const create = (
  as: FollowUpActor,
  change: object = {},
  writes: ReturnType<typeof port> = port(),
) =>
  createFollowUp(
    as,
    {
      name: "followups.create.v1",
      input: { ...input, personId, ...change },
    },
    writes,
  );
const update = (
  as: FollowUpActor,
  change: object = {},
  writes: ReturnType<typeof port> = port(),
) =>
  updateFollowUp(
    as,
    {
      name: "followups.update.v1",
      followUpId: id,
      input: { ...input, revision: 3, ...change },
    },
    writes,
  );

describe("creating a follow-up", () => {
  it("tells the responsible person", async () => {
    const writes = port();
    expect(await create(actor(manager), {}, writes)).toEqual({ id });
    expect(writes.log).toEqual([
      ["create", "Anrufen"],
      ["announce", otherId, 1, ownId],
    ]);
  });

  it("needs a visible person and the right to manage", async () => {
    await expect(create(actor(["followup.manage"]))).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(create(actor(["person.read"]))).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      create(actor(manager), { personId: unknownId }),
    ).rejects.toMatchObject({ code: "not_found" });
    expect(() => create(actor(manager, { simulation: true }))).toThrow();
  });

  it("rejects archived people and people without an account", async () => {
    await expect(
      create(actor(manager), {}, port(stored, true)),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      create(actor(manager), { responsibleId: unknownId }),
    ).rejects.toMatchObject({ code: "invalid" });
  });
});

describe("changing a follow-up", () => {
  const own = { ...stored, responsibleId: ownId };

  it("lets the responsible person change it without any right", async () => {
    const writes = port(own);
    const change = { responsibleId: ownId, dueOn: "2027-01-12" };
    await update(actor(), change, writes);
    expect(writes.log).toEqual([
      ["change", expect.objectContaining({ remindedAt: null, notices: 1 })],
    ]);
    await expect(update(actor(), {}, port(own))).rejects.toMatchObject({
      code: "forbidden",
    });
  });

  it("tells whoever takes it over", async () => {
    const writes = port(own);
    await update(actor(manager), {}, writes);
    expect(writes.log).toContainEqual(["announce", otherId, 2, ownId]);
  });

  it("hides it from others and lets readers only read", async () => {
    await expect(update(actor())).rejects.toMatchObject({ code: "not_found" });
    await expect(update(actor(["followup.read"]))).rejects.toMatchObject({
      code: "forbidden",
    });
  });

  it("stores the result once", async () => {
    const complete = (followUp: StoredFollowUp, revision = 3) => {
      const writes = port(followUp);
      return completeFollowUp(
        actor(),
        {
          name: "followups.complete.v1",
          followUpId: id,
          input: { revision, result: "Kommt zum Kaffee" },
        },
        writes,
      ).then(() => writes.log);
    };
    expect(await complete(own)).toEqual([
      ["change", { completedAt: now, result: "Kommt zum Kaffee" }],
    ]);
    await expect(complete(own, 2)).rejects.toMatchObject({ code: "conflict" });
    await expect(complete({ ...own, completedAt: now })).rejects.toMatchObject({
      code: "conflict",
    });
  });

  it("moves it to a later day only", async () => {
    const writes = port(own);
    const postpone = (dueOn: string) =>
      postponeFollowUp(
        actor(),
        {
          name: "followups.postpone.v1",
          followUpId: id,
          input: { revision: 3, dueOn },
        },
        writes,
      );
    await postpone("2027-02-01");
    expect(writes.log).toEqual([
      ["change", { dueOn: "2027-02-01", remindedAt: null }],
    ]);
    await expect(postpone("2027-01-05")).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("is deleted only by those who manage it", async () => {
    const command = {
      name: "followups.delete.v1",
      followUpId: id,
    } as const;
    await expect(
      deleteFollowUp(actor(), command, port(own)),
    ).rejects.toMatchObject({ code: "forbidden" });
    const writes = port();
    await deleteFollowUp(actor(manager), command, writes);
    expect(writes.log).toEqual([["remove"]]);
  });
});

describe("reminding", () => {
  it("reminds of what is still open and due", async () => {
    const remind = async (followUp: StoredFollowUp | null) => {
      const writes = port(followUp);
      await remindOfFollowUps({ ...writes, due: () => Promise.resolve([id]) });
      return writes.log;
    };
    expect(await remind({ ...stored, dueOn: today })).toEqual([
      ["change", { notices: 2, remindedAt: now }],
      ["announce", otherId, 2, undefined],
    ]);
    expect(await remind(stored)).toEqual([]);
    expect(await remind({ ...stored, dueOn: today, completedAt: now })).toEqual(
      [],
    );
    expect(await remind(null)).toEqual([]);
  });
});

describe("listing follow-ups", () => {
  const label = (labelled: string) => ({
    id: labelled,
    firstName: "Ada",
    lastName: "Muster",
  });
  const listed = {
    ...stored,
    title: "Anrufen",
    note: "",
    result: "",
    source: "CONTACT",
    responsibleId: ownId,
    responsible: label(ownId),
    person: label(personId),
    contact: { email: "ada@example.test", phone: null },
    createdAt: now,
  } as const;
  const list = async (as: FollowUpActor, change: object = {}) =>
    (
      await listFollowUps(
        as,
        { name: "followups.list.v1", filter: { view: "OWN", page: 1 } },
        {
          list: () => Promise.resolve([{ ...listed, ...change }]),
          possibleDuplicates: (ids) =>
            Promise.resolve(new Map(ids.map((guest) => [guest, [label(id)]]))),
        },
      )
    ).followUps[0];

  it("shows the contact of an open request to whoever answers it", async () => {
    expect(await list(actor())).toMatchObject({
      contact: listed.contact,
      personVisible: false,
      possibleDuplicates: [{ id }],
      canEdit: true,
      canManage: false,
    });
    expect(await list(actor(), { completedAt: now })).toMatchObject({
      contact: null,
      possibleDuplicates: [],
      canEdit: false,
    });
    expect(await list(actor(), { source: "MANUAL" })).toMatchObject({
      contact: null,
    });
    expect(
      await list(actor(["person.read"], { level: 2 }), { source: "MANUAL" }),
    ).toMatchObject({ contact: null, personVisible: true });
  });

  it("names no person in a notification", () => {
    expect(followUpSubjects([listed])).toEqual([
      {
        id,
        title: "Anrufen",
        detail: "Aufgabe bis 10.01.2027",
        path: "/aufgaben",
      },
    ]);
    expect(followUpSubjects([{ ...listed, responsible: null }])).toMatchObject([
      { path: "/aufgaben?ansicht=offen" },
    ]);
  });
});

const contact: StaffContactInput = {
  id,
  firstName: "Gerd",
  lastName: "Gast",
  email: "gerd@example.test",
  phone: null,
  message: "Ich möchte mich taufen lassen.",
  campusId,
  occasionId,
};
const settings: ContactSettingsInput = {
  enabled: true,
  intro: "Hallo",
  consent: "Ich stimme zu.",
  revision: 2,
  occasions: [{ id: occasionId, name: "Taufe" }],
  routes: [{ campusId: null, occasionId, responsibleId: otherId }],
};

const groupId = "00000000-0000-4000-8000-0000000000e1";
const leaderId = "00000000-0000-4000-8000-0000000000e2";

function contactPort(
  saved: ContactSettingsInput | null = settings,
  { exists = false, account = true } = {},
) {
  const log: unknown[] = [];
  const tx: ContactTransaction = {
    exists: () => Promise.resolve(exists),
    loadSettings: () => Promise.resolve(saved),
    campuses: () => Promise.resolve([{ id: campusId, name: "Mitte" }]),
    hasAccount: () => Promise.resolve(account),
    contactOf: (id) =>
      Promise.resolve(
        id === groupId ? { name: "Chor", campusId, personId: leaderId } : null,
      ),
    createContact: ({ title, dueOn, responsibleId, consent }) => {
      log.push({ title, dueOn, responsibleId, consent });
      return Promise.resolve({ notices: 1 });
    },
    saveSettings: ({ enabled }) => {
      log.push({ enabled });
      return Promise.resolve();
    },
    announce: ({ responsibleId }) => {
      log.push(["announce", responsibleId]);
      return Promise.resolve();
    },
  };
  return {
    log,
    tx,
    today: () => today,
    inTransaction: <T>(work: (tx: ContactTransaction) => Promise<T>) =>
      work(tx),
  };
}
const request = async (
  writes: ReturnType<typeof contactPort>,
  change: object = {},
) => {
  await requestContact(
    {
      name: "followups.request-contact.v1",
      input: { ...contact, consent: true, website: "", ...change },
    },
    writes,
  );
  return writes.log;
};

describe("contact requests", () => {
  it("creates one follow-up for the responsible person", async () => {
    expect(await request(contactPort())).toEqual([
      {
        title: "Kontaktanfrage: Taufe",
        dueOn: "2027-01-09",
        responsibleId: otherId,
        consent: "Ich stimme zu.",
      },
      ["announce", otherId],
    ]);
    expect(await request(contactPort(settings, { exists: true }))).toEqual([]);
  });

  it("goes to the office without a rule or without an account", async () => {
    const [, announced] = await request(contactPort(), { occasionId: null });
    expect(announced).toEqual(["announce", null]);
    const [, lost] = await request(contactPort(settings, { account: false }));
    expect(lost).toEqual(["announce", null]);
  });

  it("goes to the contact of the group that it is about", async () => {
    const about = { groupId, campusId: null };
    const [created, announced] = await request(contactPort(), about);
    expect(created).toMatchObject({
      title: "Kontaktanfrage: Chor",
      responsibleId: leaderId,
    });
    expect(announced).toEqual(["announce", leaderId]);
    await expect(
      request(contactPort(), { groupId: unknownId }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("drops what programs send and stays closed until it is on", async () => {
    expect(await request(contactPort(), { website: "spam" })).toEqual([]);
    await expect(request(contactPort(null))).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(
      request(contactPort(), { occasionId: unknownId }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      request(contactPort(), { email: null, phone: null }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("can be entered by the staff of the campus", async () => {
    const record = (as: FollowUpActor, change: object = {}) => {
      const writes = contactPort(null);
      return Promise.resolve()
        .then(() =>
          recordContact(
            as,
            {
              name: "followups.record-contact.v1",
              input: { ...contact, occasionId: null, ...change },
            },
            writes,
          ),
        )
        .then(() => writes.log);
    };
    expect(await record(actor(manager))).toMatchObject([
      { title: "Kontaktanfrage", consent: null },
      ["announce", null],
    ]);
    await expect(
      record(actor(manager), { campusId: null }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe("the contact form", () => {
  it("shows nothing but the parish while it is off", async () => {
    const show = (saved: ContactSettingsInput | null, groupId?: string) =>
      getPublicForm(
        { name: "followups.get-public-form.v1", groupId },
        {
          ...contactPort(saved).tx,
          parish: () => Promise.resolve("Gemeinde"),
        },
      );
    expect(await show(null)).toEqual({
      parish: "Gemeinde",
      enabled: false,
      intro: "",
      consent: "",
      occasions: [],
      campuses: [],
      group: null,
    });
    expect(await show(settings, groupId)).toMatchObject({
      group: "Chor",
      occasions: [],
      campuses: [],
    });
    await expect(show(settings, unknownId)).rejects.toMatchObject({
      code: "not_found",
    });
    expect(await show(settings)).toMatchObject({
      consent: "Ich stimme zu.",
      campuses: [{ id: campusId }],
    });
  });

  it("offers the staff its own campuses", async () => {
    const form = (as: FollowUpActor, managesSome: boolean) =>
      getContactForm(as, {
        ...contactPort().tx,
        managesSome: () => managesSome,
      });
    expect(await form(actor(manager), true)).toMatchObject({
      campuses: [{ id: campusId }],
    });
    expect(await form(actor(), true)).toMatchObject({ campuses: [] });
    await expect(form(actor(), false)).rejects.toMatchObject({
      code: "forbidden",
    });
  });

  it("is changed only with the right to manage settings", async () => {
    const save = (
      as: FollowUpActor,
      change: object = {},
      writes: ReturnType<typeof contactPort> = contactPort(),
    ) =>
      Promise.resolve()
        .then(() =>
          updateContactSettings(
            as,
            {
              name: "followups.update-settings.v1",
              input: { ...settings, ...change },
            },
            writes,
          ),
        )
        .then(() => writes.log);
    const office = actor(["settings.manage"]);
    expect(await save(office)).toEqual([{ enabled: true }]);
    await expect(save(actor(manager))).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(save(office, { revision: 1 })).rejects.toMatchObject({
      code: "conflict",
    });
    await expect(
      save(office, {}, contactPort(settings, { account: false })),
    ).rejects.toMatchObject({ code: "invalid" });
    const [route] = settings.routes;
    await expect(
      save(office, { routes: [route, route] }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      save(office, { routes: [{ ...route, campusId: unknownId }] }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(save(office, { occasions: [] })).rejects.toMatchObject({
      code: "invalid",
    });
  });

  it("names the responsible people in the administration", async () => {
    const person = { id: otherId, firstName: "Ada", lastName: "Muster" };
    const read = (as: FollowUpActor) =>
      getContactSettings(as, {
        ...contactPort().tx,
        names: () => Promise.resolve([person]),
      });
    expect(await read(actor(["settings.manage"]))).toMatchObject({
      routes: [{ responsible: person }],
    });
    await expect(read(actor(manager))).rejects.toMatchObject({
      code: "forbidden",
    });
  });
});

describe("routeFor", () => {
  it("prefers the most exact rule, the occasion before the campus", () => {
    const rule = (at: string | null, about: string | null, name: string) => ({
      campusId: at,
      occasionId: about,
      responsibleId: name,
    });
    const rules = [
      rule(null, null, "any"),
      rule(campusId, null, "campus"),
      rule(null, occasionId, "occasion"),
      rule(campusId, occasionId, "both"),
    ];
    const chosen = (at: string | null, about: string | null, from = rules) =>
      routeFor(from, { campusId: at, occasionId: about })?.responsibleId;
    expect(chosen(campusId, occasionId)).toBe("both");
    expect(chosen(campusId, occasionId, rules.slice(0, 3))).toBe("occasion");
    expect(chosen(campusId, null)).toBe("campus");
    expect(chosen(null, null)).toBe("any");
    expect(chosen(null, null, rules.slice(1))).toBeUndefined();
  });
});

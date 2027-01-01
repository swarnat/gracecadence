import type { RoutineInput } from "@gemeinde/contracts/routines";
import type { Permission } from "@gemeinde/contracts/access";
import { describe, expect, it, vi } from "vitest";
import type { RoutineActor, RoutineTarget } from "./capabilities.js";
import {
  archiveRoutine,
  createRoutine,
  listPreviewPeople,
  previewRoutine,
  updateRoutine,
  type StoredRoutine,
} from "./routines.js";
import {
  recordRoutineEvent,
  runRoutine,
  transferRoutines,
  type LoadedRun,
} from "./runs.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [group, person, leader, template, status, routineId] = [
  1, 2, 3, 4, 5, 6,
].map(uuid) as [string, string, string, string, string, string];
const today = "2027-05-10";

const routine: RoutineInput = {
  name: "Begrüßung",
  trigger: {
    kind: "MEMBERSHIP",
    groupId: group,
    from: "PENDING",
    to: "ACTIVE",
  },
  templateId: template,
  followUp: {
    title: "Anrufen",
    note: "",
    dueInDays: 3,
    responsibleId: leader,
  },
};
const statusRoutine: RoutineInput = {
  ...routine,
  trigger: { kind: "PERSON_STATUS", from: null, to: status },
};
/** Manages the routines of one group, or of everything. */
const actor = (scope: "GROUP" | "GLOBAL" | "NONE"): RoutineActor => ({
  simulation: false,
  allows: (permission: Permission, target?: RoutineTarget) =>
    permission === "routine.manage" &&
    (scope === "GLOBAL" ||
      (scope === "GROUP" && !!target?.groupIds?.includes(group))),
});

function memory(stored: Partial<StoredRoutine> = {}) {
  const create = vi.fn(() => Promise.resolve({ id: routineId }));
  const update = vi.fn(() => Promise.resolve());
  const setArchivedAt = vi.fn(() => Promise.resolve());
  const tx = {
    loadRoutine: () =>
      Promise.resolve({
        ...routine,
        id: routineId,
        revision: 1,
        archivedAt: null,
        ...stored,
      }),
    loadGroup: (id: string) =>
      Promise.resolve(
        id === group
          ? { name: "Chor", campusId: null, isParishGroup: true }
          : null,
      ),
    statusExists: (id: string) => Promise.resolve(id === status),
    templateExists: (id: string) => Promise.resolve(id === template),
    isAssignable: (id: string) => Promise.resolve(id === leader),
    create,
    update,
    setArchivedAt,
  };
  const now = new Date(today);
  return {
    create,
    update,
    setArchivedAt,
    port: {
      now: () => now,
      inTransaction: <T>(work: (writes: typeof tx) => Promise<T>) => work(tx),
    },
    tx,
  };
}
const create = (who: RoutineActor, input: RoutineInput, store = memory()) =>
  createRoutine(who, { name: "routines.create.v1", input }, store.port);
const render = (
  { subject, text }: { subject: string; text: string },
  { Vorname, Gruppe }: Record<string, string | null>,
) => ({ subject, text: `${text} ${Vorname} ${Gruppe}`, missing: [] });

describe("configuring routines", () => {
  it("needs the right for the group, or globally for the status", async () => {
    const store = memory();
    await create(actor("GROUP"), routine, store);
    expect(store.create).toHaveBeenCalledWith(routine);
    await create(actor("GLOBAL"), statusRoutine);
    for (const refused of [
      create(actor("NONE"), routine),
      create(actor("GROUP"), statusRoutine),
    ])
      await expect(refused).rejects.toMatchObject({ code: "forbidden" });
  });

  it("rejects what does not exist and a routine without effect", async () => {
    const changes: Partial<RoutineInput>[] = [
      { templateId: uuid(9) },
      { trigger: { kind: "PERSON_STATUS", from: null, to: uuid(9) } },
      { templateId: null, followUp: null },
      {
        followUp: {
          title: "Anrufen",
          note: "",
          dueInDays: 0,
          responsibleId: uuid(9),
        },
      },
      {
        trigger: {
          kind: "MEMBERSHIP",
          groupId: group,
          from: "ACTIVE",
          to: "ACTIVE",
        },
      },
    ];
    for (const change of changes)
      await expect(
        (async () => create(actor("GLOBAL"), { ...routine, ...change }))(),
      ).rejects.toMatchObject({ code: "invalid" });
  });

  it("keeps an archived template and refuses an outdated revision", async () => {
    const store = memory({ templateId: uuid(9) });
    const change = (revision: number) =>
      updateRoutine(
        actor("GROUP"),
        {
          name: "routines.update.v1",
          routineId,
          input: { ...routine, templateId: uuid(9), revision },
        },
        store.port,
      );
    await change(1);
    expect(store.update).toHaveBeenCalledOnce();
    await expect(change(0)).rejects.toMatchObject({ code: "conflict" });
  });

  it("pauses and resumes", async () => {
    const running = memory();
    const archive = (store: typeof running, archived: boolean) =>
      archiveRoutine(
        actor("GROUP"),
        { name: "routines.archive.v1", routineId, input: { archived } },
        store.port,
      );
    await archive(running, false);
    expect(running.setArchivedAt).not.toHaveBeenCalled();
    await archive(running, true);
    expect(running.setArchivedAt).toHaveBeenCalledWith(
      routineId,
      new Date(today),
    );
    const paused = memory({ archivedAt: new Date(0) });
    await archive(paused, false);
    expect(paused.setArchivedAt).toHaveBeenCalledWith(routineId, null);
  });

  it("lists people for a preview only with the right", async () => {
    const people = vi.fn(() => Promise.resolve([]));
    const list = (scope: "GROUP" | "GLOBAL", groupId: string | null) =>
      listPreviewPeople(
        actor(scope),
        { name: "routines.list-preview-people.v1", groupId },
        { loadGroup: memory().tx.loadGroup, people },
      );
    await expect(list("GROUP", null)).rejects.toMatchObject({
      code: "forbidden",
    });
    expect(people).not.toHaveBeenCalled();
    await list("GROUP", group);
    await list("GLOBAL", null);
    expect(people.mock.calls).toEqual([[group], [null]]);
  });

  it("previews mail and task for one person", async () => {
    const anna = {
      id: person,
      firstName: "Anna",
      lastName: "Neu",
      email: "anna@example.test",
    };
    const preview = (found: typeof anna | null, seesAddress = true) =>
      previewRoutine(
        actor("GROUP"),
        { name: "routines.preview.v1", input: { routine, personId: person } },
        {
          loadGroup: memory().tx.loadGroup,
          today: () => today,
          findPerson: () => Promise.resolve(found),
          seesAddress: () => Promise.resolve(seesAddress),
          loadTemplate: () =>
            Promise.resolve({ subject: "Willkommen", text: "Hallo" }),
          label: (id) =>
            Promise.resolve({ id, firstName: "Lea", lastName: "Leitung" }),
          render,
        },
      );
    expect(await preview(anna)).toMatchObject({
      mail: { hasAddress: true, text: "Hallo Anna Chor" },
      followUp: { dueOn: "2027-05-13", responsible: { firstName: "Lea" } },
    });
    expect((await preview(anna, false)).mail?.hasAddress).toBeNull();
    await expect(preview(null)).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("running routines", () => {
  const event = {
    name: "membership.state-changed.v1" as const,
    eventId: uuid(7),
    groupId: group,
    personId: person,
    from: "PENDING" as const,
    to: "ACTIVE" as const,
    effectiveOn: today,
  };
  async function record(change: Partial<typeof event> | { from: "LEFT" }) {
    const createRun = vi.fn(() => Promise.resolve({ id: "run" }));
    const queue = vi.fn(() => Promise.resolve());
    await recordRoutineEvent(
      { ...event, ...change },
      {
        today: () => today,
        routines: () =>
          Promise.resolve([{ id: routineId, trigger: routine.trigger }]),
        createRun,
        queue,
      },
    );
    return [createRun.mock.calls.length, queue.mock.calls.length];
  }

  it("starts only for the change that it names", async () => {
    expect(await record({})).toEqual([1, 1]);
    expect(await record({ from: "LEFT" })).toEqual([0, 0]);
  });
  it("waits for a change in the future", async () => {
    expect(await record({ effectiveOn: "2027-06-01" })).toEqual([1, 0]);
  });

  async function run(change: Partial<LoadedRun> = {}, runs = 1) {
    let open = true;
    const effects: string[] = [];
    const log = (entry: string) => {
      effects.push(entry);
      return Promise.resolve();
    };
    const loaded: LoadedRun = {
      id: "run",
      dueOn: today,
      person: {
        id: person,
        firstName: "Anna",
        lastName: "Neu",
        email: "anna@example.test",
      },
      group: { name: "Chor", archived: false },
      state: "ACTIVE",
      routine: { ...routine, archived: false },
      template: { subject: "Willkommen", text: "Hallo" },
      ...change,
    };
    const tx = {
      claim: () => Promise.resolve(open ? loaded : null),
      finish(_: string, outcome: string) {
        open = false;
        return log(outcome);
      },
      sendMail: (_: string, { text }: { text: string }) => log(text),
      createFollowUp: ({ dueOn }: { dueOn: string }) => log(dueOn),
    };
    for (let index = 0; index < runs; index++)
      await runRoutine("run", {
        today: () => today,
        render,
        inTransaction: (work) => work(tx),
      });
    return effects;
  }

  it("sends the mail and creates the task once", async () => {
    const everything = ["Hallo Anna Chor", "2027-05-13", "DONE"];
    expect(await run({}, 2)).toEqual(everything);
    expect(
      await run({ transition: { from: "PENDING", to: "ACTIVE" } }),
    ).toEqual(everything);
  });
  it("does nothing if the change no longer holds", async () => {
    const reasons: Partial<LoadedRun>[] = [
      { state: "LEFT" },
      // Entered ahead, but by now the change happened on an earlier day.
      { transition: { from: "ACTIVE", to: "ACTIVE" } },
      // It was put off, and the run for the former day comes late.
      { transition: { from: "PENDING", to: "PENDING" } },
      { person: null },
      { group: { name: "Chor", archived: true } },
      { routine: { ...routine, archived: true } },
    ];
    for (const reason of reasons)
      expect(await run(reason)).toEqual(["SKIPPED"]);
  });
  it("leaves out the mail for somebody without an address", async () => {
    const anna = { id: person, firstName: "Anna", lastName: "N", email: null };
    expect(await run({ person: anna })).toEqual(["2027-05-13", "DONE"]);
  });
  it("leaves a run alone until its day", async () => {
    expect(await run({ dueOn: "2027-06-01" })).toEqual([]);
  });
});

describe("merging people", () => {
  it("leaves one run for each change", async () => {
    const run = (id: string, dueOn: string, waiting = true) => ({
      id,
      routineId: "welcome",
      dueOn,
      waiting,
    });
    const finish = vi.fn(() => Promise.resolve());
    const move = vi.fn(() => Promise.resolve());
    await transferRoutines(
      {
        name: "routines.transfer-person.v1",
        fromPersonId: person,
        toPersonId: uuid(9),
      },
      {
        move,
        finish,
        runs: () =>
          Promise.resolve([
            run("first", "2027-06-01"),
            run("second", "2027-06-01"),
            run("late", "2027-05-10"),
            run("acted", "2027-05-10", false),
            { ...run("other", "2027-06-01"), routineId: "goodbye" },
          ]),
      },
    );
    expect(move).toHaveBeenCalledWith(person, uuid(9));
    expect(finish.mock.calls).toEqual([
      ["second", "SKIPPED"],
      ["late", "SKIPPED"],
    ]);
  });
});

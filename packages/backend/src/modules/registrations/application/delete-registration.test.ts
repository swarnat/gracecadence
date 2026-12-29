import type { RegistrationState } from "@gemeinde/contracts/registrations";
import { UseCaseError } from "@gemeinde/foundation";
import { describe, expect, it } from "vitest";
import {
  deleteRegistration,
  type RegistrationDeletionTransaction,
} from "./delete-registration.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [id, role, person] = [uuid(1), uuid(2), uuid(3)];
const offer = {
  id: uuid(4),
  startsOn: "2027-07-10",
  endsOn: "2027-07-17",
  deadline: "2027-05-01",
  capacity: 1,
  occupyingRoleIds: [role],
  approval: "AUTOMATIC" as const,
  strictOrder: false,
  minAge: null,
  maxAge: null,
  description: "",
  group: {
    id: uuid(5),
    name: "Freizeit",
    state: "ACTIVE" as const,
    campusId: null,
  },
};

async function run(
  state: RegistrationState | null,
  today = "2027-06-01",
  { right = "registration.manage", simulation = false } = {},
) {
  const log: string[] = [];
  const note = (entry: string) => {
    log.push(entry);
    return Promise.resolve();
  };
  const tx: RegistrationDeletionTransaction = {
    loadApplicants: () => Promise.resolve([]),
    loadMembers: () => Promise.resolve([]),
    loadWaiting: () => Promise.resolve([]),
    confirm: () => note("confirm"),
    enroll: () => note("enroll"),
    announcePromotion: () => note("mail"),
    loadRegistration: () =>
      Promise.resolve(
        state && {
          registration: {
            id,
            state,
            submittedAt: "2027-04-01T10:00:00.000Z",
            person: { id: person, firstName: "Kim", lastName: "Test" },
          },
          roleId: role,
          submittedById: person,
          offer,
        },
      ),
    cancel: () => note("cancel"),
    withdraw: () => note("withdraw"),
    remove: () => note("remove"),
    shortenGuests: () => note("shorten"),
  };
  const result = deleteRegistration(
    { simulation, allows: (wanted) => wanted === right },
    { name: "registrations.delete.v1", registrationId: id },
    { today: () => today, inTransaction: (_, work) => work(tx) },
  );
  const code = await result.then(
    () => "ok",
    (error: unknown) =>
      error instanceof UseCaseError ? error.code : String(error),
  );
  return { code, log };
}

describe("deleting a registration", () => {
  it("frees a place that is still taken", async () => {
    expect(await run("CONFIRMED")).toEqual({
      code: "ok",
      log: ["cancel", "withdraw", "remove", "shorten"],
    });
    expect((await run("WAITLISTED")).log).toEqual([
      "cancel",
      "remove",
      "shorten",
    ]);
  });

  it("only removes it once it ended or the offer is over", async () => {
    expect((await run("REJECTED")).log).toEqual(["remove", "shorten"]);
    expect((await run("CANCELLED")).log).toEqual(["remove", "shorten"]);
    expect((await run("CONFIRMED", "2027-07-18")).log).toEqual([
      "remove",
      "shorten",
    ]);
  });

  it("requires the right to manage and no simulation", async () => {
    const refused = { code: "forbidden", log: [] };
    expect(
      await run("CONFIRMED", undefined, { right: "registration.read" }),
    ).toEqual(refused);
    expect(await run("CONFIRMED", undefined, { simulation: true })).toEqual(
      refused,
    );
    expect(await run(null)).toEqual({ code: "not_found", log: [] });
  });
});

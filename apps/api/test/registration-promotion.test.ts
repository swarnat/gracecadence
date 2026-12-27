import type { Registration } from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { matchingMail, mailText } from "./mailbox";
import { apiTest } from "./support/api";
import type { Client } from "./support/http-client";
import { path, registrationBuilders, type Camp } from "./support/registrations";

const api = apiTest();
const { env, office } = api;
const { camp, child, parents, body, submit, own, members } =
  registrationBuilders(api);

const cancel = (by: Client, id: string) =>
  by.call(`${path}/${id}/cancel`, "POST");
/** A full camp with one place, whose second child waits. */
async function fullCamp(label: string) {
  const offer = await camp(label, 1);
  const [first, second] = (await parents(2, label)).map((parent) =>
    requireFixture(parent),
  );
  const placed = requireFixture(first);
  const waiting = requireFixture(second);
  const register = async ({ id, session }: typeof placed, name: string) => {
    const { id: personId } = await child(id, name);
    const [registration] = await submit(session, body(offer, [personId]));
    return { personId, id: requireFixture(registration).id };
  };
  return {
    offer,
    placed: { ...placed, child: await register(placed, label + "platz") },
    waiting: { ...waiting, child: await register(waiting, label + "warte") },
  };
}
const stateOf = async (by: Client, offer: Camp) =>
  (await own(by, offer))?.registrations.map(({ state }) => state);
const promotions = (registrationId: string) =>
  env.db.registrationOutbox.findMany({ where: { registrationId } });

describe("Abmelden und Nachrücken", () => {
  it("lässt nach einer Abmeldung genau ein Kind nachrücken und benachrichtigt die Eltern", async () => {
    const { offer, placed, waiting } = await fullCamp("Absage");
    expect((await cancel(waiting.session, placed.child.id)).status).toBe(403);
    // A repeated or simultaneous call must not give the place away twice.
    const answers = await Promise.all([
      cancel(placed.session, placed.child.id),
      cancel(placed.session, placed.child.id),
    ]);
    for (const answer of [
      ...answers,
      await cancel(placed.session, placed.child.id),
    ]) {
      expect(answer.status).toBe(200);
      expect((await answer.json()) as Registration).toMatchObject({
        state: "CANCELLED",
      });
    }
    expect(await members(offer)).toEqual([waiting.child.personId]);
    expect(await stateOf(placed.session, offer)).toEqual([]);
    expect(await stateOf(waiting.session, offer)).toEqual(["CONFIRMED"]);
    expect(await promotions(waiting.child.id)).toMatchObject([
      {
        name: "registration.promoted.v1",
        payload: { offerId: offer.id, personId: waiting.child.personId },
      },
    ]);
    const mail = [
      "absage1@example.test",
      "Anmeldung bestätigt: Absage",
    ] as const;
    expect(await mailText(env.mailUrl, ...mail)).toContain("Absagewarte");
    expect(await matchingMail(env.mailUrl, ...mail)).toHaveLength(1);
  });

  it("lässt nach einem Austritt durch die Leitung nachrücken", async () => {
    const { offer, placed, waiting } = await fullCamp("Austritt");
    await office.add(`/api/groups/${offer.groupId}/members`, {
      personId: placed.child.personId,
      roleId: offer.guest,
      state: "LEFT",
      validFrom: "2036-01-01",
    });
    expect(await stateOf(waiting.session, offer)).toEqual(["CONFIRMED"]);
    expect(await promotions(waiting.child.id)).toHaveLength(1);
  });

  it("verwirft die Nachricht, wenn der Platz vor dem Versand wieder frei wird", async () => {
    const { offer, placed, waiting } = await fullCamp("Kurzzeit");
    await env.smtp.block(true);
    try {
      await cancel(placed.session, placed.child.id);
      await office.add(`/api/groups/${offer.groupId}/members`, {
        personId: waiting.child.personId,
        roleId: offer.guest,
        state: "LEFT",
        validFrom: "2036-01-01",
      });
    } finally {
      await env.smtp.block(false);
    }
    const key = `registration-promoted:${waiting.child.id}:${waiting.id}`;
    await expect
      .poll(
        async () =>
          (await env.db.outboundMail.findUnique({ where: { key } }))
            ?.canceledAt,
        { timeout: 30_000 },
      )
      .toBeInstanceOf(Date);
  });

  it("lässt bei mehr Plätzen nachrücken", async () => {
    const { offer, waiting } = await fullCamp("Erweitert");
    const { startsOn, endsOn, deadline } = requireFixture(
      await own(waiting.session, offer),
    );
    await office.json(`/api/offers/${offer.id}`, "PATCH", {
      startsOn,
      endsOn,
      deadline,
      capacity: 2,
      occupyingRoleIds: [offer.guest],
      approval: "AUTOMATIC",
      strictOrder: false,
      minAge: null,
      maxAge: null,
      description: "",
      revision: 0,
    });
    expect(await members(offer)).toHaveLength(2);
    expect(await promotions(waiting.child.id)).toHaveLength(1);
  });

  it("lässt nach dem Archivieren einer Person nachrücken", async () => {
    const { offer, placed, waiting } = await fullCamp("Wegzug");
    await office.json(`/api/people/${placed.child.personId}/archive`, "PATCH", {
      archived: true,
    });
    expect(await stateOf(waiting.session, offer)).toEqual(["CONFIRMED"]);
  });
});

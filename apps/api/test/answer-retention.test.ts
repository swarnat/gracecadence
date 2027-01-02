import type { OfferRegistrations } from "@gemeinde/contracts/registrations";
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { today } from "./support/dates";
import { registrationBuilders } from "./support/registrations";
import { waitFor } from "./support/wait";

const api = apiTest();
const { env, office, person } = api;
const { camp, body, members } = registrationBuilders(api);

const daysAgo = (count: number) => {
  const day = new Date(today + "T00:00:00.000Z");
  day.setUTCDate(day.getUTCDate() - count);
  return day;
};

/** An offer that ended with one answered registration. */
async function endedOffer(name: string, endedDaysAgo: number) {
  const offer = await camp(name, 5);
  const question = randomUUID();
  await office.json(`/api/offers/${offer.id}/fields`, "PUT", {
    revision: 0,
    fields: [
      {
        id: question,
        label: "Allergien",
        kind: "TEXT",
        required: false,
        level: 3,
        options: [],
        archived: false,
      },
    ],
  });
  const { id } = await person(name);
  await office.add(`/api/offers/${offer.id}/registrations`, {
    ...body(offer, [id], { [question]: "Nüsse" }),
    contactId: id,
  });
  await env.db.offer.update({
    where: { id: offer.id },
    data: {
      startsOn: daysAgo(endedDaysAgo + 7),
      endsOn: daysAgo(endedDaysAgo),
      deadline: daysAgo(endedDaysAgo + 14),
    },
  });
  return offer;
}
const registered = async (offer: { id: string }) =>
  requireFixture(
    (
      await office.json<OfferRegistrations>(
        `/api/offers/${offer.id}/registrations`,
      )
    ).registrations[0],
  );
const answers = async (offer: { id: string }) =>
  Object.values((await registered(offer)).values);
const nightlyJob = () =>
  env.db
    .$executeRaw`INSERT INTO pgboss.job (name) VALUES ('gemeinde-guest-registration-cleanup')`;

it("löscht Antworten nach der eingestellten Frist", async () => {
  const old = await endedOffer("Fristende", 31);
  const recent = await endedOffer("Fristlauf", 30);
  const { settings } = await office.json<{
    settings: { answerRetentionDays: number };
  }>("/api/directory");
  expect(settings.answerRetentionDays).toBe(30);

  await nightlyJob();
  await waitFor(
    async () => !(await answers(old)).length,
    "Die Antworten wurden nicht gelöscht.",
  );
  expect(await answers(recent)).toEqual(["Nüsse"]);
  // Who took part stays known.
  expect((await registered(old)).state).toBe("CONFIRMED");
  expect(await members(old)).toHaveLength(1);

  const change = (answerRetentionDays: number) =>
    office.call("/api/admin/settings", "PATCH", {
      name: "Gemeinde",
      reminderHours: 48,
      answerRetentionDays,
      imprintUrl: null,
      privacyUrl: null,
    });
  for (const days of [0, 366]) expect((await change(days)).status).toBe(400);
  expect((await change(29)).status).toBe(200);
  await nightlyJob();
  await waitFor(
    async () => !(await answers(recent)).length,
    "Die kürzere Frist wirkte nicht.",
  );

  const { id } = await registered(old);
  const changes = await env.db.auditLog.findMany({
    where: { model: "Registration", recordId: id, operation: "UPDATE" },
    orderBy: { at: "desc" },
    take: 1,
  });
  expect(changes).toMatchObject([{ actorId: null }]);
  expect(JSON.stringify(changes)).not.toContain("Nüsse");
});

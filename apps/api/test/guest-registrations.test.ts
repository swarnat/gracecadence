import { requireFixture } from "../../../tests/fixture";
import type { GuestRegistration } from "@gemeinde/contracts/guest-registrations";
import type { OfferRegistrations } from "@gemeinde/contracts/registrations";
import { describe, expect, it } from "vitest";
import { mailsTo, mailText } from "./mailbox";
import { apiTest } from "./support/api";
import { tokenFrom } from "./support/http-client";
import { registrationBuilders, type Camp } from "./support/registrations";
import { steadyRateWindow, waitFor } from "./support/wait";

const api = apiTest();
const { env, office, client, login, person, group, member, grant, invite } =
  api;
const { camp, members } = registrationBuilders(api);
const visitor = client();
const link = "/api/registration-link/";

async function publicCamp(name: string, capacity: number, extra = {}) {
  const offer = await camp(name, capacity, extra);
  await office.json(`/api/offers/${offer.id}/publication`, "PATCH", {
    published: true,
  });
  return offer;
}
const form = (offer: Camp, email: string, children: string[], self = false) => {
  const answers = { birthDate: null, roleId: offer.guest, values: {} };
  return {
    id: crypto.randomUUID(),
    website: "",
    contact: { firstName: "Gisela", lastName: "Neu", email, phone: "0123" },
    entries: [
      ...(self ? [{ person: null, ...answers }] : []),
      ...children.map((firstName) => ({
        person: { firstName, lastName: "Neu" },
        ...answers,
      })),
    ],
  };
};
const send = (offer: Camp, input: object) =>
  visitor.call(`/api/public/offers/${offer.id}/registrations`, "POST", input);
const tokenOf = async (offer: Camp, email: string) =>
  tokenFrom(
    await mailText(env.mailUrl, email, "Anmeldung bestätigen: " + offer.name),
  );
const open = (step: string, token: string, extra = {}) =>
  visitor.json<GuestRegistration>(link + step, "POST", { token, ...extra });
const listed = async (offer: Camp) =>
  (
    await office.json<OfferRegistrations>(
      `/api/offers/${offer.id}/registrations`,
    )
  ).registrations;

describe("Anmeldung ohne Konto", () => {
  it("belegt erst nach der Bestätigung einen Platz", async () => {
    const offer = await publicCamp("Gastfreizeit", 1);
    const email = "gisela.neu@example.test";
    const plain = form(offer, email, ["Gabi"]);
    // Only the staff can link families.
    const input = {
      ...plain,
      entries: plain.entries.map((entry) => ({ ...entry, child: true })),
    };
    for (const time of ["first", "again"])
      expect((await send(offer, input)).status, time).toBe(200);
    const token = await tokenOf(offer, email);
    expect(await mailsTo(env.mailUrl, email)).toHaveLength(1);
    expect(await listed(offer)).toEqual([]);
    expect(await members(offer)).toEqual([]);
    expect(await env.db.person.count({ where: { email } })).toBe(0);
    expect(await open("preview", token)).toMatchObject({
      confirmed: false,
      people: [{ firstName: "Gabi", lastName: "Neu" }],
    });

    const confirmed = await open("confirm", token);
    expect(confirmed.registrations).toMatchObject([
      { state: "CONFIRMED", person: { firstName: "Gabi" } },
    ]);
    expect(await open("confirm", token)).toEqual(confirmed);
    const contact = await env.db.person.findFirstOrThrow({
      where: { email },
      include: { status: true },
    });
    expect(contact.status?.name).toBe("Gast");
    expect(
      await env.db.relationship.count({ where: { targetId: contact.id } }),
    ).toBe(0);
    const audited = await env.db.auditLog.findMany({
      where: {
        model: "Registration",
        recordId: requireFixture(confirmed.registrations[0]).id,
      },
    });
    expect(audited.length).toBeGreaterThan(0);
    expect(new Set(audited.map(({ actorId }) => actorId))).toEqual(
      new Set([contact.id]),
    );
    expect(await listed(offer)).toMatchObject([
      { guest: true, submittedBy: { id: contact.id }, possibleDuplicates: [] },
    ]);
    const request = await env.db.guestRegistration.findUniqueOrThrow({
      where: { id: input.id },
    });
    expect(request.details).toBeNull();
  });

  it("zeigt nur die Anmeldung zum Link und lässt sie zurückziehen", async () => {
    const offer = await publicCamp("Linkfreizeit", 1);
    const [first, second] = [
      "link.eins@example.test",
      "link.zwei@example.test",
    ];
    const tokens: string[] = [];
    for (const [email, child] of [
      [first, "Lina"],
      [second, "Lars"],
    ] as const) {
      await send(offer, form(offer, email, [child]));
      const token = await tokenOf(offer, email);
      tokens.push(token);
      await open("confirm", token);
    }
    const [one = "", two = ""] = tokens;
    const own = await open("preview", one);
    expect(own.registrations).toMatchObject([
      { person: { firstName: "Lina" } },
    ]);
    const other = await open("preview", two);
    expect(other.registrations).toMatchObject([
      { state: "WAITLISTED", person: { firstName: "Lars" } },
    ]);
    const registrationId = own.registrations[0]?.id;
    expect(
      (
        await visitor.call(link + "cancel", "POST", {
          token: two,
          registrationId,
        })
      ).status,
    ).toBe(404);
    expect(
      (await open("cancel", one, { registrationId })).registrations,
    ).toMatchObject([{ state: "CANCELLED" }]);
    expect((await open("preview", two)).registrations).toMatchObject([
      { state: "CONFIRMED" },
    ]);
    // The mail leads guests to their link, because they have no account.
    const promoted = await mailText(
      env.mailUrl,
      second,
      "Anmeldung bestätigt: " + offer.name,
    );
    expect(tokenFrom(promoted)).toBe(two);
    expect(
      (await visitor.call(link + "preview", "POST", { token: "x".repeat(43) }))
        .status,
    ).toBe(404);
  });

  it("verfällt nach 24 Stunden", async () => {
    const offer = await publicCamp("Verfallsfreizeit", 1);
    const email = "verfall@example.test";
    const input = form(offer, email, [], true);
    await send(offer, input);
    const token = await tokenOf(offer, email);
    const request = await env.db.guestRegistration.findUniqueOrThrow({
      where: { id: input.id },
    });
    expect(+request.expiresAt - +request.createdAt).toBeGreaterThan(86_390_000);
    expect(+request.expiresAt - +request.createdAt).toBeLessThan(86_410_000);
    await env.db.guestRegistration.update({
      where: { id: input.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    for (const step of ["preview", "confirm"])
      expect(
        (await visitor.call(link + step, "POST", { token })).status,
        step,
      ).toBe(400);
    expect(await listed(offer)).toEqual([]);

    // The nightly job clears what was not confirmed.
    await env.db
      .$executeRaw`INSERT INTO pgboss.job (name) VALUES ('gemeinde-guest-registration-cleanup')`;
    await waitFor(async () => {
      const { details } = await env.db.guestRegistration.findUniqueOrThrow({
        where: { id: input.id },
      });
      return details === null;
    }, "Unbestätigte Angaben wurden nicht gelöscht.");
  });

  it("weist auf mögliche Dubletten hin, ohne sie zusammenzuführen", async () => {
    const offer = await publicCamp("Dublettenfreizeit", 3);
    const email = "bekannt@example.test";
    const known = await person("Gisela", email, { lastName: "Alt" });
    const input = form(offer, email, ["Dora"]);
    // Only the mail address is known, no other test uses this name.
    input.contact.lastName = "Einmalig";
    await send(offer, input);
    await open("confirm", await tokenOf(offer, email));
    const [registration] = await listed(offer);
    expect(registration).toMatchObject({
      person: { firstName: "Dora" },
      possibleDuplicates: [{ firstName: "Gisela", lastName: "Einmalig" }],
    });
    const duplicate = registration?.submittedBy.id ?? "";
    expect(duplicate).not.toBe(known.id);

    // Without access to the other person, the hint would give them away.
    const staff = await person("Dublettenteam", "dublettenteam@example.test");
    const users = await group("Dublettenrechte", "USER");
    await member(users.id, staff.id, requireFixture(users.roles[0]).id);
    await grant(users.id, "registration.manage");
    await invite(staff.id, "dublettenteam@example.test");
    const session = await login("dublettenteam@example.test");
    const hint = async () =>
      (
        await session.json<OfferRegistrations>(
          `/api/offers/${offer.id}/registrations`,
        )
      ).registrations[0]?.possibleDuplicates.length;
    expect(await hint()).toBe(0);
    // Names alone do not tell whose mail address it is.
    await grant(users.id, "person.read", "GLOBAL", undefined, 2);
    expect(await hint()).toBe(0);
    await grant(users.id, "person.read", "GLOBAL", undefined, 3);
    expect(await hint()).toBe(1);

    // The hint ends once the staff has decided that this is somebody else.
    await office.json("/api/people/" + duplicate, "PATCH", { statusId: null });
    expect((await listed(offer))[0]?.possibleDuplicates).toEqual([]);
  });

  it("schützt vor Programmen und vielen E-Mails an eine Adresse", async () => {
    const offer = await publicCamp("Schutzfreizeit", 3);
    const email = "flut@example.test";
    const trapped = form(offer, email, ["Bot"]);
    expect(
      (await send(offer, { ...trapped, website: "https://spam.test" })).status,
    ).toBe(200);
    expect(
      await env.db.guestRegistration.count({ where: { offerId: offer.id } }),
    ).toBe(0);
    await steadyRateWindow();
    const answers: number[] = [];
    for (let attempt = 0; attempt < 6; attempt += 1)
      answers.push((await send(offer, form(offer, email, ["Kim"]))).status);
    expect(answers).toEqual([200, 200, 200, 200, 200, 429]);
    const hidden = await camp("Verborgene Freizeit", 1);
    // Requests for a hidden offer do not use up the limit of the address.
    const spared = "neu@example.test";
    for (let attempt = 0; attempt < 6; attempt += 1)
      expect((await send(hidden, form(hidden, spared, ["Kim"]))).status).toBe(
        404,
      );
    expect((await send(offer, form(offer, spared, ["Kim"]))).status).toBe(200);
  });
});

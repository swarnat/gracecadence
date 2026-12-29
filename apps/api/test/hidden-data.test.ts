import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { mailText, matchingMail } from "./mailbox";
import { PASSWORD } from "./environment";
import { apiTest } from "./support/api";
import { tokenFrom } from "./support/http-client";
import { registrationBuilders } from "./support/registrations";

const api = apiTest();
const { env, office, client, login, person, group, member, grant, invite } =
  api;
const { camp, body } = registrationBuilders(api);

type Right = [permission: string, groupId?: string, level?: number];

/** Somebody with an account and exactly these rights. */
async function staff(label: string, rights: Right[]) {
  const users = await group("Rechte " + label, "USER");
  const email = label.toLowerCase() + "@example.test";
  const { id } = await person(label, email);
  await member(users.id, id, requireFixture(users.roles[0]).id);
  for (const [permission, groupId, level] of rights)
    await grant(
      users.id,
      permission,
      groupId ? "GROUP" : "GLOBAL",
      groupId,
      level,
    );
  await invite(id, email);
  return { id, users, session: await login(email) };
}

const reset = "Passwort zurücksetzen";

describe("Verborgene Daten", () => {
  it("schickt keine Links an eine frühere Adresse und richtet den Zugang neu ein", async () => {
    const [before, after] = ["frueher@example.test", "jetzt@example.test"];
    const { id } = await person("Umzug", before);
    await invite(id, before);
    const session = await login(before);
    const forgot = (email: string) =>
      client().call("/api/auth/reset-request", "POST", { email });
    await forgot(before);
    const link = tokenFrom(await mailText(env.mailUrl, before, reset));
    const profile = "/api/people/" + id;
    await office.json(profile, "PATCH", { email: after });
    expect(await office.json(profile + "/invitation")).toMatchObject({
      hasAccount: true,
      loginEmail: before,
    });
    // Neither the old link nor a new one opens the account.
    const used = await client().call("/api/auth/reset", "POST", {
      token: link,
      password: PASSWORD + "2",
    });
    expect(used.status).toBe(400);
    await forgot(before);
    expect(
      await env.db.accountToken.count({
        where: { personId: id, kind: "RESET" },
      }),
    ).toBe(1);
    expect(await matchingMail(env.mailUrl, before, reset)).toHaveLength(1);

    // The address was changed after somebody checked it.
    const renewal = await office.call(profile + "/invitation", "POST", {
      email: before,
    });
    expect(renewal.status).toBe(409);

    await invite(id, after);
    expect((await session.call("/api/auth/me")).status).toBe(401);
    await login(after);
    expect(await office.json(profile + "/invitation")).toMatchObject({
      state: "ACCEPTED",
      loginEmail: null,
    });
  });

  it("öffnet beim Zusammenführen kein Konto über eine offene Einladung", async () => {
    const [kept, former] = ["bleibt@example.test", "konto@example.test"];
    const { id } = await person("Bleibt", kept);
    await office.add(`/api/people/${id}/invitation`, {});
    const token = tokenFrom(
      await mailText(env.mailUrl, kept, "Einladung zur Gemeindeplanung"),
    );
    const twin = await person("Dublette", former);
    await invite(twin.id, former);
    await office.json(`/api/people/${id}/merge`, "POST", {
      sourceId: twin.id,
      takeFromSource: [],
    });
    const accepted = await client().call(
      "/api/auth/accept-invitation",
      "POST",
      {
        token,
        password: PASSWORD + "3",
      },
    );
    expect(accepted.status).toBe(400);
    await login(former);
  });

  it("öffnet durch eine Anmeldung keine weiteren Personendaten", async () => {
    const offer = await camp("Einblick", 5);
    const circle = await group("Kreis Einblick");
    const { id } = await person("Nora", "nora@example.test");
    await member(circle.id, id, requireFixture(circle.roles[0]).id);
    const { session } = await staff("Neugier", [
      ["registration.manage", offer.groupId],
      ["person.read", circle.id, 1],
      ["person.read", offer.groupId, 3],
    ]);
    const register = () =>
      session.call(`/api/offers/${offer.id}/registrations`, "POST", {
        ...body(offer, [id]),
        contactId: id,
      });
    expect((await register()).status).toBe(403);
    expect(await session.json("/api/people/" + id)).not.toHaveProperty("email");
    expect(await env.db.registration.count({ where: { personId: id } })).toBe(
      0,
    );
  });

  it("verrät bei Altersgrenzen kein Geburtsdatum", async () => {
    const offer = await camp("Altersfrage", 5, { minAge: 3 });
    const circle = await group("Kreis Altersfrage");
    const { id } = await person("Olga", "olga@example.test");
    await member(circle.id, id, requireFixture(circle.roles[0]).id);
    const { session } = await staff("Altersrater", [
      ["registration.manage", offer.groupId],
      ["person.read", circle.id, 1],
    ]);
    const answer = await session.call(
      `/api/offers/${offer.id}/registrations`,
      "POST",
      { ...body(offer, [id]), contactId: id },
    );
    expect(answer.status).toBe(403);
    expect(await answer.text()).toContain("Geburtsdatum du sehen darfst");
  });

  it("zeigt Benutzergruppen nur der Rechteverwaltung", async () => {
    const { id, users } = await staff("Rechtetraeger", []);
    const { session } = await staff("Gruppenleser", [
      ["person.read"],
      ["group.read"],
    ]);
    const names = async (by: typeof session) =>
      (
        await by.json<{ memberships: { groupName: string }[] }>(
          `/api/people/${id}/activity`,
        )
      ).memberships.map((item) => item.groupName);
    expect(await names(office)).toEqual(["Rechte Rechtetraeger"]);
    expect(await names(session)).toEqual([]);
    const members = "/api/people?groupId=" + users.id;
    expect((await session.call(members)).status).toBe(404);
    expect((await office.call(members)).status).toBe(200);

    await office.add("/api/admin/directory/campuses", { name: "Campus Sicht" });
    const manager = await staff("Raumverwaltung", [["resource.manage"]]);
    const approvers = async (by: typeof session) =>
      (
        await by.json<{ groups: { id: string }[] }>("/api/resources/options")
      ).groups.map((item) => item.id);
    expect(await approvers(office)).toContain(users.id);
    expect(await approvers(manager.session)).not.toContain(users.id);
  });
});

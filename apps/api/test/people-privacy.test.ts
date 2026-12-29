import { disclosureOperation } from "@gemeinde/backend/people";
import { requireFixture } from "../../../tests/fixture";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mailText } from "./mailbox";
import { today } from "./support/dates";
import { apiTest } from "./support/api";

const { env, office, login, person, groupType, group, member, grant, invite } =
  apiTest();

describe("Feldstufen und Gruppenrechte für Personendaten", () => {
  it("wendet Feldstufen und Gruppenrechte in Profil, Suche, CSV, Historie und Kommunikation an", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Nord",
    });
    const south = await office.add("/api/admin/directory/campuses", {
      name: "Süd",
    });
    const statuses = await Promise.all(
      ["Gast Feldstufen", "Mitglied Feldstufen", "Kind Feldstufen"].map(
        (name) => office.add("/api/admin/directory/person-statuses", { name }),
      ),
    );
    const statusRoute =
      "/api/admin/directory/person-statuses/" + requireFixture(statuses[0]).id;
    expect(
      await office.json(statusRoute, "PATCH", { name: "Gast (registriert)" }),
    ).toMatchObject({
      name: "Gast (registriert)",
    });
    expect(
      await office.json(statusRoute, "PATCH", { archived: true }),
    ).toMatchObject({
      archivedAt: expect.any(String) as unknown,
    });
    const statusesWhileArchived = await office.json<{
      statuses: { id: string }[];
    }>("/api/directory");
    expect(statusesWhileArchived.statuses.map(({ id }) => id)).not.toContain(
      requireFixture(statuses[0]).id,
    );
    expect(
      await office.json(statusRoute, "PATCH", { archived: false }),
    ).toMatchObject({ archivedAt: null });
    const parents = await Promise.all([person("Kim"), person("Jan")]);
    const child = await office.add("/api/people", {
      firstName: "Mika",
      lastName: "Integration",
      campusId: campus.id,
      statusId: requireFixture(statuses[2]).id,
      officeNote: "Bürogeheimnis",
    });
    expect(
      await env.db.userAccount.count({ where: { personId: child.id } }),
    ).toBe(0);
    for (const { id } of parents)
      await office.add("/api/people/" + child.id + "/relationships", {
        kind: "PARENT",
        targetId: id,
      });
    expect(await office.json("/api/people/" + child.id)).toMatchObject({
      relationships: [{ kind: "PARENT" }, { kind: "PARENT" }],
    });
    const childFromParent = await office.json<{
      relationships: { kind: string; person: { id: string } }[];
    }>("/api/people/" + requireFixture(parents[0]).id);
    expect(childFromParent.relationships).toMatchObject([
      { kind: "CHILD", person: { id: child.id } },
    ]);

    const relation = await office.add(
      "/api/people/" + child.id + "/relationships",
      {
        kind: "PARENT",
        targetId: requireFixture(parents[0]).id,
      },
    );
    const reverseRelation =
      "/api/people/" +
      requireFixture(parents[0]).id +
      "/relationships/" +
      relation.id +
      "/archive";
    expect(await office.json(reverseRelation, "PATCH")).toEqual({ ok: true });
    expect(
      await office.json("/api/people/" + requireFixture(parents[0]).id),
    ).toMatchObject({
      relationships: [],
    });
    expect(
      await office.add(
        "/api/people/" + requireFixture(parents[0]).id + "/relationships",
        {
          kind: "CHILD",
          targetId: child.id,
        },
      ),
    ).toMatchObject({ id: relation.id });

    const customType = await office.add<{
      id: string;
      roles: { id: string; name: string }[];
    }>("/api/group-types", {
      name: "Rollenprüfung",
      purpose: "OTHER",
      roles: ["Teilnahme", "Teilnahme"],
    });
    expect(customType.roles).toHaveLength(1);
    const typeRoute = "/api/group-types/" + customType.id;
    expect(
      await office.json(typeRoute, "PATCH", {
        name: "Rollenprüfung",
        purpose: "OTHER",
        roles: ["Koordination"],
      }),
    ).toMatchObject({
      roles: expect.arrayContaining([
        customType.roles[0],
        expect.objectContaining({ name: "Koordination" }),
      ]) as unknown,
    });
    await office.add("/api/groups", {
      name: "Rollenprüfung",
      typeId: customType.id,
      state: "ACTIVE",
    });
    expect(
      (
        await office.call(typeRoute, "PATCH", {
          name: "Rollenprüfung",
          purpose: "USER",
          roles: ["Teilnahme"],
        })
      ).status,
    ).toBe(400);

    const team = await group("Leitung Nord");
    const other = await group("Unterteam", "TEAM", { parentId: team.id });
    const teamType = await groupType("TEAM");
    expect(
      (
        await office.call("/api/groups/" + team.id, "PATCH", {
          name: "Leitung Nord",
          typeId: teamType.id,
          state: "ACTIVE",
          parentId: other.id,
        })
      ).status,
    ).toBe(400);
    expect(
      await env.db.group.findUnique({ where: { id: team.id } }),
    ).toMatchObject({ parentId: null });
    expect(await office.json<unknown[]>("/api/groups")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: other.id,
          parentId: team.id,
          type: expect.objectContaining({ purpose: "TEAM" }) as unknown,
        }),
      ]),
    );
    const carrier = await group("Rechte Nord", "USER");
    const dormant = await group("Entwurfsrechte", "USER", { state: "DRAFT" });
    const lead = await person("Leitung");
    await member(carrier.id, lead.id, requireFixture(carrier.roles[0]).id);
    await member(dormant.id, lead.id, requireFixture(dormant.roles[0]).id);
    await member(
      team.id,
      requireFixture(parents[0]).id,
      requireFixture(team.roles[0]).id,
    );
    await member(team.id, child.id, requireFixture(team.roles[0]).id);
    await grant(carrier.id, "person.read", "GROUP", team.id, 3);
    await grant(carrier.id, "person.export", "GROUP", team.id, 3);
    await grant(carrier.id, "group.read", "GROUP", team.id);
    await grant(carrier.id, "mail.send", "GROUP", team.id);
    await grant(dormant.id, "person.read", "GLOBAL", undefined, 5);
    expect(
      (
        await office.call("/api/access/grants", "POST", {
          recipientId: carrier.id,
          permission: "song.assign",
          scope: "GROUP",
          scopeId: other.id,
        })
      ).status,
    ).toBe(400);
    await invite(lead.id, "leitung@example.test");
    const viewer = await login("leitung@example.test");
    expect(await viewer.json("/api/people/" + child.id)).not.toHaveProperty(
      "officeNote",
    );
    expect(await viewer.json("/api/people?q=Bürogeheimnis")).toEqual([]);
    expect(await viewer.json("/api/people?q=jan%40example.test")).toEqual([]);
    expect(await viewer.json("/api/people?q=kim%40example.test")).toMatchObject(
      [{ id: requireFixture(parents[0]).id }],
    );
    expect(
      (await viewer.call("/api/people/" + requireFixture(parents[1]).id))
        .status,
    ).toBe(403);
    const csv = await (await viewer.call("/api/people/export.csv")).text();
    expect(csv).toContain('"email"');
    expect(csv).not.toMatch(/officeNote|Bürogeheimnis|jan@example/);
    await office.json("/api/people/" + child.id, "PATCH", {
      firstName: "Mika-Marie",
      officeNote: "Aktualisierte Büronotiz",
    });
    const history = await viewer.json("/api/people/" + child.id + "/history");
    expect(JSON.stringify(history)).not.toContain("officeNote");
    expect(history).toMatchObject([
      { actorId: null, actorHidden: true, after: { firstName: "Mika-Marie" } },
      expect.anything(),
    ]);
    const note = await office.json("/api/access/explain", "POST", {
      personId: lead.id,
      targetPersonId: child.id,
      permission: "person.read",
      target: {},
      field: "officeNote",
    });
    expect(note).toMatchObject({
      allowed: false,
      level: 3,
      requiredLevel: 5,
      sources: [{ groupName: "Rechte Nord" }],
    });
    const sim = await office.call("/api/people/" + child.id, "GET", undefined, {
      "x-simulate-person": lead.id,
    });
    expect(await sim.json()).not.toHaveProperty("officeNote");
    expect(
      (
        await office.call(
          "/api/people/" + child.id,
          "PATCH",
          { lastName: "Nein" },
          { "x-simulate-person": lead.id },
        )
      ).status,
    ).toBe(403);
    expect(await viewer.json("/api/mail/recipients")).toMatchObject([
      { id: requireFixture(parents[0]).id },
    ]);
    expect(
      (
        await viewer.call("/api/mail/messages", "POST", {
          personIds: [requireFixture(parents[1]).id],
          subject: "Gesperrt",
          text: "Gesperrt",
        })
      ).status,
    ).toBe(403);
    const template = await office.add("/api/mail/templates", {
      name: "Begrüßungstest",
      subject: "Test für {{Vorname}}",
      text: "Hallo {{Vorname}} {{Nachname}}, {{officeNote}}",
    });
    const queuedMessages = () =>
      env.db.outboundMail.count({ where: { key: { startsWith: "message:" } } });
    const beforeRejectedMessage = await queuedMessages();
    expect(
      (
        await viewer.call("/api/mail/messages", "POST", {
          personIds: [
            requireFixture(parents[0]).id,
            requireFixture(parents[1]).id,
          ],
          templateId: template.id,
        })
      ).status,
    ).toBe(403);
    expect(await queuedMessages()).toBe(beforeRejectedMessage);
    const templateRoute = "/api/mail/templates/" + template.id;
    expect(
      (await viewer.call(templateRoute, "PATCH", { archived: true })).status,
    ).toBe(403);
    await office.json(templateRoute, "PATCH", { archived: true });
    const activeTemplates = await viewer.json<{ id: string }[]>(
      "/api/mail/templates",
    );
    expect(activeTemplates.map(({ id }) => id)).not.toContain(template.id);
    expect(
      (
        await viewer.call("/api/mail/messages", "POST", {
          groupId: team.id,
          templateId: template.id,
        })
      ).status,
    ).toBe(404);
    await office.json(templateRoute, "PATCH", { archived: false });
    await viewer.add("/api/mail/messages", {
      groupId: team.id,
      templateId: template.id,
    });
    expect(
      await mailText(env.mailUrl, "kim@example.test", "Test für Kim"),
    ).toBe("Hallo Kim Integration,");
    const view = await office.add("/api/people/views", {
      name: "Nordansicht",
      filters: { campusId: campus.id },
      columns: ["lastName"],
    });
    expect(await office.json("/api/people/views")).toMatchObject([
      { id: view.id, filters: { campusId: campus.id }, columns: ["lastName"] },
    ]);

    const viewArchive = "/api/people/views/" + view.id + "/archive";
    expect((await viewer.call(viewArchive, "PATCH")).status).toBe(404);
    expect(await office.json(viewArchive, "PATCH")).toEqual({ ok: true });
    expect(await office.json("/api/people/views")).toEqual([]);
    expect(
      await office.add("/api/people/views", {
        name: "Nordansicht",
        filters: { campusId: campus.id },
        columns: ["firstName"],
      }),
    ).toMatchObject({ id: view.id, columns: ["firstName"] });

    const duplicateCsv =
      "Vorname;Nachname;Mail\nKim;Integration;kim@example.test\nJan;Integration;jan@example.test\nNeu;Import;neu@example.test";
    const mapping = {
      firstName: "Vorname",
      lastName: "Nachname",
      email: "Mail",
    };
    const preview = await office.json<{ rows: { duplicates: string[] }[] }>(
      "/api/people/import/preview",
      "POST",
      { csv: duplicateCsv, mapping },
    );
    expect(preview.rows.map((row) => row.duplicates.length)).toEqual([2, 2, 0]);
    expect(
      await office.json("/api/people/import", "POST", {
        csv: duplicateCsv,
        mapping,
        rows: [3],
      }),
    ).toEqual({ count: 1 });
    const rollbackCsv = `firstName,lastName,campusId
CsvRuecknahme,Import,${campus.id}
CsvFehlstandort,Import,${randomUUID()}`;
    expect(
      (
        await office.call("/api/people/import", "POST", {
          csv: rollbackCsv,
          mapping: {},
          rows: [1, 2],
        })
      ).status,
    ).toBe(404);
    expect(
      await env.db.person.count({ where: { firstName: "CsvRuecknahme" } }),
    ).toBe(0);
    await office.json(
      "/api/people/" + requireFixture(parents[0]).id + "/archive",
      "PATCH",
      {
        archived: true,
      },
    );
    expect(await viewer.json("/api/mail/recipients")).toEqual([]);
    for (const segment of ["", "/history", "/activity"]) {
      expect(
        (
          await viewer.call(
            "/api/people/" + requireFixture(parents[0]).id + segment,
          )
        ).status,
      ).toBe(404);
    }
    const roster = await viewer.json<{ personId: string }[]>(
      "/api/groups/" + team.id + "/members?at=" + today,
    );
    expect(roster.map((row) => row.personId)).not.toContain(
      requireFixture(parents[0]).id,
    );
    // Other files archive people in the same environment.
    expect(
      await office.json<{ id: string }[]>("/api/people?archived=true"),
    ).toContainEqual(
      expect.objectContaining({ id: requireFixture(parents[0]).id }),
    );
    await office.json(
      "/api/people/" + requireFixture(parents[0]).id + "/archive",
      "PATCH",
      {
        archived: false,
      },
    );
    expect(await viewer.json("/api/mail/recipients")).toMatchObject([
      { id: requireFixture(parents[0]).id },
    ]);
    await member(
      team.id,
      requireFixture(parents[1]).id,
      requireFixture(team.roles[0]).id,
      "2020-03-01",
    );
    await member(
      team.id,
      requireFixture(parents[1]).id,
      requireFixture(team.roles[0]).id,
      "2020-05-15",
      "LEFT",
    );
    const periodInput = {
      personId: requireFixture(parents[1]).id,
      roleId: requireFixture(team.roles[0]).id,
      state: "ACTIVE",
      validFrom: "2020-04-10",
    };
    const memberRoute = "/api/groups/" + team.id + "/members";
    expect(
      (
        await office.call(memberRoute, "POST", {
          ...periodInput,
          validTo: periodInput.validFrom,
        })
      ).status,
    ).toBe(400);
    const inserted = await office.add(memberRoute, periodInput);
    expect(inserted).toMatchObject({
      validFrom: "2020-04-10",
      validTo: "2020-05-15",
    });
    const replacement = await office.add(memberRoute, periodInput);
    expect(replacement).toMatchObject({
      validFrom: "2020-04-10",
      validTo: "2020-05-15",
    });
    expect(replacement.id).not.toBe(inserted.id);
    expect(
      await env.db.membership.findUnique({ where: { id: inserted.id } }),
    ).toMatchObject({
      archivedAt: expect.any(Date) as unknown,
    });
    const versions = await office.json<
      {
        id: string;
        personId: string;
        validFrom: string;
        validTo: string | null;
      }[]
    >("/api/groups/" + team.id + "/member-history");
    expect(
      versions.filter(
        ({ personId }) => personId === requireFixture(parents[1]).id,
      ),
    ).toMatchObject([
      { validFrom: "2020-05-15", validTo: null },
      { id: replacement.id, validFrom: "2020-04-10", validTo: "2020-05-15" },
      { validFrom: "2020-03-01", validTo: "2020-04-10" },
    ]);
    const archivedOn = "2020-03-15T10:00:00.000Z";
    await env.db.auditLog.createMany({
      data: [
        {
          model: "Person",
          operation: "UPDATE",
          recordId: requireFixture(parents[1]).id,
          at: new Date(archivedOn),
          after: { archivedAt: archivedOn },
        },
        // A disclosure says nothing about the state of the person.
        {
          model: "Person",
          operation: disclosureOperation,
          recordId: requireFixture(parents[1]).id,
          at: new Date("2020-03-20T10:00:00.000Z"),
        },
        {
          model: "Person",
          operation: "UPDATE",
          recordId: requireFixture(parents[1]).id,
          at: new Date("2020-04-15T10:00:00.000Z"),
          after: { archivedAt: null },
        },
      ],
    });
    const teamPath = "/api/groups/" + team.id + "/members?at=";
    expect(await viewer.json(teamPath + "2020-04-01")).toEqual([]);
    expect(await viewer.json(teamPath + "2020-05-01")).toMatchObject([
      { personId: requireFixture(parents[1]).id },
    ]);
    await grant(carrier.id, "membership.edit", "GROUP", team.id);
    expect(
      (
        await viewer.call("/api/groups/" + team.id + "/members", "POST", {
          personId: requireFixture(parents[1]).id,
          roleId: requireFixture(team.roles[0]).id,
          validFrom: today,
          state: "ACTIVE",
        })
      ).status,
    ).toBe(403);
    await grant(carrier.id, "person.read", "GLOBAL", undefined, 1);
    await grant(carrier.id, "person.edit", "GROUP", team.id, 3);
    expect(
      (await viewer.call("/api/people/" + requireFixture(parents[1]).id))
        .status,
    ).toBe(200);
    expect(
      (
        await viewer.call(
          "/api/people/" + child.id + "/relationships",
          "POST",
          {
            targetId: requireFixture(parents[1]).id,
            kind: "PARENT",
          },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await viewer.call("/api/people/" + child.id, "PATCH", {
          campusId: south.id,
        })
      ).status,
    ).toBe(403);
    const bundle = await office.add("/api/access/bundles", {
      name: "Wiki Zuständigkeit",
      entries: [{ permission: "wiki.read" }],
    });
    const bundleRoute = "/api/access/bundles/" + bundle.id;
    const bundled = await office.add("/api/access/grants", {
      recipientId: carrier.id,
      bundleId: bundle.id,
      scope: "GROUP",
      scopeId: team.id,
    });
    expect(
      (
        await office.call(bundleRoute, "PATCH", {
          name: "Wiki Zuständigkeit",
          entries: [{ permission: "audit.read" }],
        })
      ).status,
    ).toBe(400);
    expect(
      await env.db.bundleRevision.count({ where: { bundleId: bundle.id } }),
    ).toBe(1);
    await office.json(bundleRoute, "PATCH", {
      name: "Wiki Zuständigkeit",
      entries: [{ permission: "wiki.edit" }],
    });
    const explainWiki = () =>
      office.json("/api/access/explain", "POST", {
        personId: lead.id,
        permission: "wiki.edit",
        target: { groupIds: [team.id] },
      });
    expect(await explainWiki()).toMatchObject({
      allowed: true,
      sources: [{ grantId: bundled.id }],
    });
    expect(
      await env.db.bundleRevision.count({ where: { bundleId: bundle.id } }),
    ).toBe(2);
    await office.json(bundleRoute + "/archive", "PATCH", { archived: true });
    expect(
      await env.db.grant.findUnique({ where: { id: bundled.id } }),
    ).toMatchObject({
      archivedAt: expect.any(Date) as unknown,
    });
    await office.json(bundleRoute + "/archive", "PATCH", { archived: false });
    expect(await explainWiki()).toMatchObject({ allowed: false, sources: [] });

    const retired = await grant(carrier.id, "wiki.read", "GROUP", team.id);
    const replacedGrant = await office.json<{ id: string }>(
      "/api/access/grants/" + retired.id,
      "PATCH",
      {
        recipientId: carrier.id,
        permission: "wiki.edit",
        scope: "GROUP",
        scopeId: team.id,
      },
    );
    expect(replacedGrant.id).not.toBe(retired.id);
    expect(await explainWiki()).toMatchObject({
      allowed: true,
      sources: [{ grantId: replacedGrant.id }],
    });
    expect(
      await env.db.grant.findUnique({ where: { id: retired.id } }),
    ).toMatchObject({
      archivedAt: expect.any(Date) as unknown,
    });
    const retirePath = "/api/access/grants/" + retired.id + "/archive";
    const archivedGrant = await office.json(retirePath, "PATCH");
    expect(await office.json(retirePath, "PATCH")).toEqual(archivedGrant);
    expect(
      (
        await office.call("/api/access/grants/" + retired.id, "PATCH", {
          recipientId: carrier.id,
          permission: "wiki.read",
          scope: "GROUP",
          scopeId: team.id,
        })
      ).status,
    ).toBe(404);
    expect(await office.json<unknown[]>("/api/admin/audit")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          model: "Campus",
          after: expect.objectContaining({ name: "Nord" }) as unknown,
          actorId: expect.any(String) as unknown,
        }),
        expect.objectContaining({
          model: "PersonStatus",
          after: expect.objectContaining({
            name: "Kind Feldstufen",
          }) as unknown,
        }),
      ]),
    );
  });

  it("verrät über Suche und Filter keine Angaben oberhalb der eigenen Stufe", async () => {
    const team = await group("Suchkreis");
    const users = await group("Suchrechte", "USER");
    const email = "geheime-adresse@example.test";
    const hidden = await person("Greta", email);
    await member(team.id, hidden.id, requireFixture(team.roles[0]).id);
    const reader = await person("Sucher", "sucher@example.test");
    await member(users.id, reader.id, requireFixture(users.roles[0]).id);
    await grant(users.id, "person.read", "GROUP", team.id, 1);
    await invite(reader.id, "sucher@example.test");
    const viewer = await login("sucher@example.test");
    const { id: statusId } = await office.add(
      "/api/admin/directory/person-statuses",
      { name: "Suchstatus" },
    );
    await office.json("/api/people/" + hidden.id, "PATCH", { statusId });
    expect(await viewer.json("/api/people?q=Greta")).toMatchObject([
      { id: hidden.id },
    ]);
    expect(await viewer.json("/api/people?q=geheime-adresse")).toEqual([]);
    expect(await viewer.json("/api/people?statusId=" + statusId)).toEqual([]);
  });
});

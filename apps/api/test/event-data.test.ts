import { requireFixture } from "../../../tests/fixture";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { futureStart, futureEnd } from "./support/dates";
import { apiTest } from "./support/api";

const { env, office, login, person, group, member, grant, invite } = apiTest();

describe("Veranstaltungsinfos", () => {
  it("speichert anpassbare Veranstaltungsinfos und Einträge getrennt und schützt sie nach Eventgruppe", async () => {
    const field = (label: string, kind: string, extra: object = {}) => ({
      id: randomUUID(),
      label,
      kind,
      required: false,
      archived: false,
      inList: true,
      options: [],
      ...extra,
    });
    const meeting = field("Treffpunkt", "TEXT");
    const planningNote = field("Interner Ablauf", "NOTE", { inList: false });
    const deadline = field("Anmeldeschluss", "DATE", { inList: false });
    const seats = field("Plätze", "NUMBER", { required: true });
    const groupChoice = field("Auswahl", "CHOICE", { options: ["A", "B"] });
    const confirmed = field("Bestätigt", "YES_NO");
    const privateNote = field("Vermerk", "NOTE", { inList: false });
    const definition = {
      name: "Freizeit API",
      entryLabel: "Teilnehmende",
      eventFields: [meeting, planningNote, deadline],
      entryFields: [seats, groupChoice, confirmed, privateNote],
    };
    const type = await office.add<{ id: string; revision: number }>(
      "/api/event-types",
      definition,
    );
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Campus Zusatzdaten",
    });
    const firstGroup = await office.add("/api/event-groups", {
      name: "Freizeit Nord",
      campusId: campus.id,
    });
    const secondGroup = await office.add("/api/event-groups", {
      name: "Freizeit Süd",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Freizeitheim",
      campusId: campus.id,
      room: "Saal",
    });
    const schedule = {
      title: "Freizeit mit Einträgen",
      startsAt: futureStart,
      endsAt: futureEnd,
      venueId: venue.id,
    };
    const first = await office.add("/api/events", {
      ...schedule,
      eventGroupId: firstGroup.id,
    });
    const second = await office.add("/api/events", {
      ...schedule,
      eventGroupId: secondGroup.id,
    });
    const firstUrl = `/api/events/${first.id}`;
    const secondUrl = `/api/events/${second.id}`;
    const assign = (path: string) =>
      office.json<{ revision: number; type: { id: string } }>(
        `${path}/type`,
        "PATCH",
        { typeId: type.id, revision: 0 },
      );
    const assigned = await assign(firstUrl);
    await assign(secondUrl);
    expect(assigned.type.id).toBe(type.id);
    const values = { typeId: type.id, typeRevision: type.revision };
    expect(
      (
        await office.call(`${firstUrl}/custom-data`, "PATCH", {
          ...values,
          revision: assigned.revision,
          values: { [deadline.id]: "2025-02-29" },
        })
      ).status,
    ).toBe(400);
    const saved = await office.json<{ revision: number; values: object }>(
      `${firstUrl}/custom-data`,
      "PATCH",
      {
        ...values,
        revision: assigned.revision,
        values: {
          [meeting.id]: "Vor dem Haupteingang",
          [planningNote.id]: "Nur im Detail",
          [deadline.id]: "2024-02-29",
        },
      },
    );
    expect(saved.values).toHaveProperty(deadline.id, "2024-02-29");
    expect(saved.values).toHaveProperty(meeting.id, "Vor dem Haupteingang");
    expect(
      (
        await office.call(`${firstUrl}/type`, "PATCH", {
          typeId: null,
          revision: saved.revision,
        })
      ).status,
    ).toBe(409);

    const body = {
      ...values,
      title: "Vertraulicher Name",
      values: {
        [seats.id]: 2,
        [groupChoice.id]: "A",
        [confirmed.id]: false,
        [privateNote.id]: "Vertraulicher Eintragstext",
      },
    };
    expect(
      (
        await office.call(`${firstUrl}/entries`, "POST", {
          ...body,
          values: {},
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await office.call(`${firstUrl}/entries`, "POST", {
          ...body,
          values: { ...body.values, [seats.id]: "2" },
        })
      ).status,
    ).toBe(400);
    const created = await office.add<{ id: string; revision: number }>(
      `${firstUrl}/entries`,
      body,
    );
    const entryUrl = `${firstUrl}/entries/${created.id}`;
    expect(
      (await office.call(`${secondUrl}/entries/${created.id}`)).status,
    ).toBe(404);
    const queries = new URLSearchParams({
      from: new Date(+new Date(futureStart) - 86400000).toISOString(),
      to: new Date(+new Date(futureEnd) + 86400000).toISOString(),
    });
    const overview = `/api/event-data/overview?${queries}`;
    expect(await office.json(overview)).toEqual([
      {
        eventId: first.id,
        fields: [
          {
            id: meeting.id,
            kind: "TEXT",
            label: "Treffpunkt",
            value: "Vor dem Haupteingang",
          },
        ],
      },
    ]);
    expect(await office.json(`${firstUrl}/entries`)).toMatchObject({
      hasMore: false,
      entries: [
        {
          values: {
            [seats.id]: 2,
            [groupChoice.id]: "A",
            [confirmed.id]: false,
          },
        },
      ],
    });
    const firstList = await office.json<{
      entries: { values: Record<string, unknown> }[];
    }>(`${firstUrl}/entries`);
    expect(requireFixture(firstList.entries[0]).values).not.toHaveProperty(
      privateNote.id,
    );

    const readerPerson = await person("Zusatzdatenleser");
    const readers = await group("Freizeit Lesende", "USER");
    await member(
      readers.id,
      readerPerson.id,
      requireFixture(readers.roles[0]).id,
    );
    await grant(readers.id, "event.read", "EVENT_GROUP", firstGroup.id);
    await invite(readerPerson.id, "zusatzdatenleser@example.test");
    const reader = await login("zusatzdatenleser@example.test");
    expect(await reader.json(firstUrl)).toMatchObject({ canReadData: false });
    expect((await reader.call(entryUrl)).status).toBe(404);
    expect(await reader.json(overview)).toEqual([]);
    await grant(readers.id, "event.data.read", "EVENT_GROUP", firstGroup.id);
    expect(await reader.json(entryUrl)).toMatchObject({
      values: { [privateNote.id]: "Vertraulicher Eintragstext" },
    });
    expect((await reader.call(`${secondUrl}/custom-data`)).status).toBe(404);
    expect(
      (await reader.call(`${firstUrl}/entries`, "POST", body)).status,
    ).toBe(403);
    expect((await reader.call("/api/event-types")).status).toBe(403);

    const schemaUrl = `/api/event-types/${type.id}`;
    const updated = await office.json<{ revision: number }>(
      schemaUrl,
      "PATCH",
      {
        ...definition,
        revision: type.revision,
        entryFields: [
          { ...seats, label: "Sitzplätze" },
          { ...groupChoice, options: ["B"] },
          confirmed,
        ],
      },
    );
    const hiddenFromReader = await reader.json<{
      values: Record<string, unknown>;
    }>(entryUrl);
    expect(hiddenFromReader.values).not.toHaveProperty(privateNote.id);
    const stale = await office.call(entryUrl, "PATCH", {
      ...body,
      revision: created.revision,
    });
    expect(stale.status).toBe(409);
    const changed = await office.json<{
      revision: number;
      values: Record<string, unknown>;
    }>(entryUrl, "PATCH", {
      ...body,
      typeRevision: updated.revision,
      revision: created.revision,
      values: { [seats.id]: 3, [groupChoice.id]: "A", [confirmed.id]: false },
    });
    expect(changed.values).toMatchObject({
      [seats.id]: 3,
      [groupChoice.id]: "A",
      [privateNote.id]: "Vertraulicher Eintragstext",
    });
    const edits = await Promise.all(
      [4, 5].map((count) =>
        office.call(entryUrl, "PATCH", {
          ...body,
          typeRevision: updated.revision,
          revision: changed.revision,
          values: {
            [seats.id]: count,
            [groupChoice.id]: "A",
            [confirmed.id]: false,
          },
        }),
      ),
    );
    expect(edits.map(({ status }) => status).sort()).toEqual([200, 409]);
    const latestEdit = (await requireFixture(
      edits.find(({ status }) => status === 200),
    ).json()) as { revision: number; values: Record<string, unknown> };
    const archived = await office.json<{ revision: number }>(
      `${entryUrl}/archive`,
      "PATCH",
      { archived: true, revision: latestEdit.revision },
    );
    expect((await reader.call(entryUrl)).status).toBe(404);
    expect(
      (await reader.call(`${firstUrl}/entries?archived=true`)).status,
    ).toBe(403);
    expect(
      await office.json(`${firstUrl}/entries?archived=true`),
    ).toMatchObject({ entries: [{ id: created.id }] });
    await office.json(`${entryUrl}/archive`, "PATCH", {
      archived: false,
      revision: archived.revision,
    });
    expect((await reader.call(entryUrl)).status).toBe(200);
    const disabled = await office.json<{
      revision: number;
      entriesEnabled: boolean;
    }>(schemaUrl, "PATCH", {
      name: definition.name,
      eventFields: definition.eventFields,
      entriesEnabled: false,
      revision: updated.revision,
    });
    expect(disabled.entriesEnabled).toBe(false);
    expect(await office.json(`${firstUrl}/entries`)).toEqual({
      entries: [],
      hasMore: false,
    });
    expect((await reader.call(entryUrl)).status).toBe(404);
    expect(
      (
        await office.call(`${firstUrl}/entries`, "POST", {
          ...body,
          typeRevision: disabled.revision,
        })
      ).status,
    ).toBe(409);
    expect(await office.json(overview)).toMatchObject([{ eventId: first.id }]);

    await office.json(schemaUrl, "PATCH", {
      name: definition.name,
      eventFields: definition.eventFields,
      entriesEnabled: true,
      revision: disabled.revision,
    });
    expect(await reader.json(entryUrl)).toMatchObject({
      title: body.title,
      values: { [seats.id]: latestEdit.values[seats.id] },
    });
    const log = await env.db.auditLog.findMany({
      where: { model: "EventCustomEntry", recordId: created.id },
    });
    expect(log.length).toBeGreaterThan(2);
    expect(JSON.stringify(log)).not.toContain("Vertraulicher");
  });
});

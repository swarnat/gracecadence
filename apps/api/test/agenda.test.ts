import { requireFixture } from "../../../tests/fixture";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { futureStart, futureEnd } from "./support/dates";
import { apiTest } from "./support/api";

const { office, client, login, person, group, member, grant, invite } =
  apiTest();

describe("Ablaufplan", () => {
  it("begrenzt Änderungen am Ablaufplan nach Eventgruppe und Aktion", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Ablauf-API",
    });
    const venue = await office.add("/api/venues", {
      name: "Ablaufraum",
      campusId: campus.id,
      room: "Saal",
    });
    const groupA = await office.add("/api/event-groups", {
      name: "Ablauf A",
      campusId: campus.id,
    });
    const groupB = await office.add("/api/event-groups", {
      name: "Ablauf B",
      campusId: campus.id,
    });
    const event = (eventGroupId: string) =>
      office.add("/api/events", {
        title: "Ablaufprobe",
        eventGroupId,
        venueId: venue.id,
        startsAt: futureStart,
        endsAt: futureEnd,
      });
    const musicTeam = await group("Technik für Ablauf", "TEAM", {
      campusId: campus.id,
    });
    const category = await office.add("/api/service-categories", {
      name: "Technik Ablauf API",
    });
    const service = await office.add("/api/services", {
      name: "Ton",
      teamId: musicTeam.id,
      categoryId: category.id,
    });
    const [a, b] = await Promise.all([event(groupA.id), event(groupB.id)]);
    const route = (id: string) => `/api/events/${id}/agenda`;
    const personData = await person("Ablaufperson");
    const room = await group("Musikredaktion Ablauf", "USER");
    await member(room.id, personData.id, requireFixture(room.roles[0]).id);
    await grant(room.id, "song.assign", "EVENT_GROUP", groupA.id);
    await grant(room.id, "agenda.read", "EVENT_GROUP", groupB.id);
    const point = {
      id: randomUUID(),
      title: "Lied",
      duration: 5,
      notes: "",
      serviceId: service.id,
      song: null,
      tasks: [{ title: "Ansage", personId: personData.id }],
    };
    expect(
      await office.json(route(a.id), "PATCH", { revision: 0, items: [point] }),
    ).toMatchObject({ revision: 1 });
    expect(
      await office.json(route(b.id), "PATCH", { revision: 0, items: [point] }),
    ).toMatchObject({ revision: 1 });
    expect(
      (await office.call(route(a.id), "PATCH", { revision: 0, items: [] }))
        .status,
    ).toBe(409);
    await invite(personData.id, "ablaufperson@example.test");
    const editor = await login("ablaufperson@example.test");
    expect(await editor.json(route(a.id))).toMatchObject({
      canChooseSongs: true,
      canEdit: false,
      canAssign: false,
      services: [{ id: service.id, teamId: musicTeam.id, selectable: false }],
      teams: [
        { id: musicTeam.id, name: "Technik für Ablauf", selectable: false },
      ],
    });
    expect(await editor.json(route(b.id))).toMatchObject({
      canChooseSongs: false,
      canEdit: false,
    });
    expect(
      (
        await editor.call(route(a.id), "PATCH", {
          revision: 1,
          items: [{ ...point, duration: 10 }],
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await editor.call(route(a.id), "PATCH", {
          revision: 1,
          items: [{ ...point, tasks: [] }],
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await editor.call(route(a.id), "PATCH", {
          revision: 1,
          items: [{ ...point, serviceId: null, teamId: musicTeam.id }],
        })
      ).status,
    ).toBe(403);
    const upload = new FormData();
    upload.set(
      "file",
      new Blob(["#Title=Ablauflied\n---\nSing mit"]),
      "ablauf.sng",
    );
    const song = await office.add("/api/songs", upload);
    const linked = {
      ...point,
      song: { id: song.id, arrangement: "Akustik", key: "D" },
    };
    expect(
      await editor.json(route(a.id), "PATCH", {
        revision: 1,
        items: [{ ...linked, serviceId: undefined }],
      }),
    ).toMatchObject({
      revision: 2,
      items: [linked],
    });
    expect(
      (
        await editor.call(route(b.id), "PATCH", {
          revision: 1,
          items: [linked],
        })
      ).status,
    ).toBe(403);
    const deniedSong = await editor.call(route(b.id) + "/songs/" + song.id);
    expect(deniedSong.status).toBe(403);
    expect(await deniedSong.json()).toEqual({
      error: {
        message: "Für diese Aktion fehlt die Berechtigung.",
        error: "Forbidden",
        statusCode: 403,
        code: "forbidden",
        status: 403,
      },
    });
    expect(
      (await editor.call(route(b.id) + "/songs?q=Ablauflied")).status,
    ).toBe(403);
    expect(
      await editor.json(route(a.id) + "/songs?q=Ablauflied"),
    ).toMatchObject({
      items: [{ id: song.id }],
      hasMore: false,
    });
    expect(await editor.json(route(a.id) + "/songs/" + song.id)).toMatchObject({
      lyrics: "Sing mit",
    });
    expect((await editor.call("/api/songs")).status).toBe(403);
    expect((await editor.call("/api/songs/" + song.id + "/file")).status).toBe(
      403,
    );
    expect(await editor.json("/api/my-agenda-tasks")).toMatchObject([
      { title: "Ansage", startsAt: futureStart },
      { title: "Ansage", startsAt: futureStart },
    ]);
  });

  it("prüft Teams in Ablaufplan-Vorlagen und Bausteinen und erhält beide bei älteren Typ-Updates", async () => {
    const team = await group("Vorlagenteam");
    const userGroup = await group("Vorlage ohne Teamtyp", "USER");
    const route = "/api/event-types";
    const typeInput = { name: "Vorlage API", eventFields: [] };
    const point = {
      title: "Predigt",
      duration: 25,
      notes: "",
      teamId: team.id,
    };
    expect((await client().call(route + "/agenda-teams")).status).toBe(401);
    expect(await office.json(route + "/agenda-teams")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: team.id, name: "Vorlagenteam" }),
      ]),
    );
    expect(
      (
        await office.call(route, "POST", {
          ...typeInput,
          agendaTemplate: [{ ...point, teamId: userGroup.id }],
        })
      ).status,
    ).toBe(400);
    const block = { ...point, title: "Anspiel" };
    expect(
      (
        await office.call(route, "POST", {
          ...typeInput,
          agendaBlocks: [{ ...block, teamId: userGroup.id }],
        })
      ).status,
    ).toBe(400);
    const type = await office.add(route, {
      ...typeInput,
      agendaTemplate: [point],
      agendaBlocks: [block],
    });
    expect(
      await office.json(route + "/" + type.id, "PATCH", {
        ...typeInput,
        name: "Vorlage API geändert",
        revision: 0,
      }),
    ).toMatchObject({
      agendaTemplate: [point],
      agendaBlocks: [block],
      revision: 1,
    });
  });
});

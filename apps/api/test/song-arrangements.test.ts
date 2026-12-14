import { requireFixture } from "../../../tests/fixture";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { pdfFixture } from "./document-fixtures";
import { futureStart, futureEnd } from "./support/dates";
import { apiTest } from "./support/api";

const { office, client, login, person, group, member, grant, invite } =
  apiTest();

describe("Arrangements, Versfolgen und Liedexport", () => {
  it("speichert Arrangements samt Noten und bewahrt alte Angaben sowie archivierte Fassungen", async () => {
    const body = new FormData();
    body.set(
      "file",
      new Blob(["#Title=Arrangement-Test\n---\nVers 1\nEin Testlied"]),
      "Testlied.sng",
    );
    const song = await office.add("/api/songs", body);
    const arrangements = "/api/songs/" + song.id + "/arrangements";
    const metadata = {
      name: "Band",
      defaultKey: "D",
      songBeamerVariant: "Testlied Band.sng",
    };
    const reader = await person("NotenLeser");
    const readers = await group("Noten lesen", "USER");
    await member(readers.id, reader.id, requireFixture(readers.roles[0]).id);
    await grant(readers.id, "song.read");
    await invite(reader.id, "notenleser@example.test");
    const viewer = await login("notenleser@example.test");
    expect(await viewer.json(arrangements)).toEqual([]);
    expect((await viewer.call(arrangements, "POST", metadata)).status).toBe(
      403,
    );
    const arrangement = await office.add(arrangements, metadata);
    const notes = new FormData();
    const pdf = pdfFixture("Noten");
    notes.set(
      "file",
      new Blob([new Uint8Array(pdf)], { type: "application/pdf" }),
      "Noten.pdf",
    );
    await office.json(
      arrangements + "/" + arrangement.id + "/score",
      "PUT",
      notes,
    );

    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Arrangementstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Arrangementgruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Arrangements-Saal",
      campusId: campus.id,
      room: "Saal",
    });
    const event = await office.add("/api/events", {
      title: "Ablauf mit Fassungen",
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    const legacy = {
      id: randomUUID(),
      title: "Alt",
      duration: 5,
      notes: "",
      tasks: [],
      song: { id: song.id, arrangement: "Akustik von früher", key: "D offen" },
    };
    const current = {
      ...legacy,
      id: randomUUID(),
      title: "Neu",
      song: {
        id: song.id,
        arrangement: "",
        arrangementId: arrangement.id,
        key: "D",
      },
    };
    const plan = "/api/events/" + event.id + "/agenda";
    await office.json(plan, "PATCH", { revision: 0, items: [legacy, current] });
    await office.json(
      arrangements + "/" + arrangement.id + "/archive",
      "PATCH",
    );
    const loaded = await office.json(plan);
    expect(loaded).toMatchObject({
      items: [legacy, current],
      arrangements: [
        {
          ...metadata,
          id: arrangement.id,
          hasScore: true,
          archivedAt: expect.any(String) as unknown,
        },
      ],
    });
    const score = await office.call(
      plan + "/arrangements/" + arrangement.id + "/score",
    );
    expect(score.status).toBe(200);
    expect(new Uint8Array(await score.arrayBuffer())).toEqual(
      new Uint8Array(pdf),
    );
    expect(
      (
        await office.call(plan, "PATCH", {
          revision: 1,
          items: [legacy, current, { ...current, id: randomUUID() }],
        })
      ).status,
    ).toBe(400);
  });

  it("speichert Versfolgen unabhängig und erhält Originalfolge und Altaufrufe", async () => {
    const source = Buffer.from(
      "\uFEFF#Title=Versfolgen\r\n#VerseOrder=Vers 2,Vers 1,Vers 2,Unbekannter Alias\r\n---\r\nVers 1\r\nHör zu\r\n---\r\nVers 2\r\nLicht",
      "utf16le",
    );
    const upload = (bytes = source) => {
      const file = new FormData();
      file.set("file", new Blob([new Uint8Array(bytes)]), "Versfolgen.sng");
      return office.add("/api/songs", file);
    };
    const song = await upload();
    const other = await upload(
      Buffer.from("#Title=Anderes Lied\n---\nVers 1\nText"),
    );
    const path = "/api/songs/" + song.id;
    const arrangements = path + "/arrangements";

    expect(await office.json(path)).toMatchObject({
      sections: [
        { position: 1, label: "Vers 1", text: "Hör zu" },
        { position: 2, label: "Vers 2", text: "Licht" },
      ],
      originalVerseOrder: [
        { label: "Vers 2", position: 2 },
        { label: "Vers 1", position: 1 },
        { label: "Vers 2", position: 2 },
        { label: "Unbekannter Alias", position: null },
      ],
    });
    expect(await office.json(arrangements)).toEqual([]);
    const base = { name: "Band", defaultKey: "C", songBeamerVariant: null };
    const first = await office.add(arrangements, {
      ...base,
      verseOrder: ["Vers 2", "vers 1", "Vers 2"],
    });
    const second = await office.add(arrangements, {
      ...base,
      name: "Akustik",
      verseOrder: ["Vers 1", "Vers 2"],
    });
    const firstPath = arrangements + "/" + first.id;
    const wrongPath = "/api/songs/" + other.id + "/arrangements/" + first.id;
    expect((await office.call(wrongPath, "PATCH", base)).status).toBe(404);
    for (const verseOrder of [
      ["Unbekannter Alias"],
      ["Vers 1\n#Title=Fremd"],
      ["Vers 1,Vers 2"],
      Array.from({ length: 501 }, () => "Vers 1"),
    ]) {
      const invalid = await office.call(firstPath, "PATCH", {
        ...base,
        verseOrder,
      });
      expect(invalid.status).toBe(400);
      expect(await invalid.text()).toMatch(/Versfolge|Versmarker/);
    }
    await office.json(firstPath, "PATCH", { ...base, defaultKey: "D" });
    expect(await upload()).toMatchObject({ id: song.id });
    expect(await office.json(arrangements)).toMatchObject([
      { id: second.id, verseOrder: ["Vers 1", "Vers 2"] },
      {
        id: first.id,
        verseOrder: ["Vers 2", "vers 1", "Vers 2"],
        defaultKey: "D",
      },
    ]);
    await office.json(firstPath, "PATCH", { ...base, verseOrder: [] });
    expect(await office.json(arrangements)).toMatchObject([
      { id: second.id, verseOrder: ["Vers 1", "Vers 2"] },
      { id: first.id, verseOrder: [] },
    ]);
    const original = await office.call(path + "/file");
    expect(Buffer.from(await original.arrayBuffer())).toEqual(source);
  });

  it("importiert und exportiert kompakte Versmarker mit Originalschreibweise und Alias", async () => {
    const upload = (bytes: Uint8Array<ArrayBuffer>) => {
      const file = new FormData();
      file.set("file", new Blob([bytes]), "Kompakte Marker.sng");
      return office.add("/api/songs", file);
    };
    const lyrics = "---\nvErS1b\nText\n---\nVerse2\nLicht\n---\n$$M=Echo\nRuf";
    const source = Buffer.from(
      "#Title=Kompakte Marker\n#VerseOrder=Vers1B,$$m=ECHO\n" + lyrics,
    );
    const song = await upload(source);
    const path = "/api/songs/" + song.id;
    expect(await office.json(path)).toMatchObject({
      sections: [
        { label: "vErS1b", marker: "vErS1b", text: "Text" },
        { label: "Verse2", marker: "Verse2", text: "Licht" },
        { label: "Echo", marker: "Echo", text: "Ruf" },
      ],
      originalVerseOrder: [
        { label: "Vers1B", position: 1 },
        { label: "$$m=ECHO", position: 3 },
      ],
    });

    const arrangements = path + "/arrangements";
    const arrangement = await office.add(arrangements, {
      name: "Kompakte Fassung",
      defaultKey: "C",
      songBeamerVariant: null,
      verseOrder: ["vErSe2", "$$m=ECHO", "VERS1b", "vErSe2"],
    });
    const downloaded = await office.call(
      arrangements + "/" + arrangement.id + "/songbeamer.sng",
    );
    expect(downloaded.status).toBe(200);
    const exported = await downloaded.text();
    expect(exported).toBe(
      "#Title=Kompakte Marker\n#VerseOrder=vErSe2,$$m=ECHO,VERS1b,vErSe2\n" +
        lyrics,
    );
    const reimported = await upload(Buffer.from(exported));
    expect(reimported.id).not.toBe(song.id);
    expect(await office.json("/api/songs/" + reimported.id)).toMatchObject({
      originalVerseOrder: [
        { label: "vErSe2", position: 2 },
        { label: "$$m=ECHO", position: 3 },
        { label: "VERS1b", position: 1 },
        { label: "vErSe2", position: 2 },
      ],
    });
    expect(
      Buffer.from(await (await office.call(path + "/file")).arrayBuffer()),
    ).toEqual(source);
  });

  it("zeigt mehrdeutige Marker-Aliase an und lehnt sie für Arrangements ab", async () => {
    const upload = (bytes: Uint8Array<ArrayBuffer>) => {
      const file = new FormData();
      file.set("file", new Blob([bytes]), "Marker-Aliase.sng");
      return office.add("/api/songs", file);
    };
    const lyrics =
      "---\n$$M=X\nfirst\n---\n$$M=$$M=X\nsecond\n---\n$$M=[<b>Echo</b>]\nRuf";
    const source = Buffer.from(
      "#Title=Marker-Aliase\n#VerseOrder=X,$$M=X\n" + lyrics,
    );
    const song = await upload(source);
    const path = "/api/songs/" + song.id;
    expect.soft(await office.json(path)).toMatchObject({
      sections: [
        { position: 1, label: "X", marker: "X", text: "first" },
        { position: 2, label: "$$M=X", marker: null, text: "second" },
        { position: 3, label: "[<b>Echo</b>]", marker: "[<b>Echo</b>]" },
      ],
      originalVerseOrder: [
        { label: "X", position: 1 },
        { label: "$$M=X", position: null },
      ],
    });

    const arrangements = path + "/arrangements";
    const metadata = {
      name: "Aliasprüfung",
      defaultKey: "C",
      songBeamerVariant: null,
    };
    const validOrder = ["X", "$$m=[<b>Echo</b>]", "$$M=$$M=X"];
    const arrangement = await office.add(arrangements, {
      ...metadata,
      verseOrder: validOrder,
    });
    const arrangementPath = arrangements + "/" + arrangement.id;
    for (const [endpoint, method, label] of [
      [arrangements, "POST", "$$M=X"],
      [arrangementPath, "PATCH", " $$m=x "],
    ] as const) {
      const response = await office.call(endpoint, method, {
        ...metadata,
        name: method === "POST" ? "Mehrdeutige Fassung" : metadata.name,
        verseOrder: [label],
      });
      expect.soft(response.status).toBe(400);
      expect
        .soft(await response.text())
        .toContain("nicht eindeutig zugeordnet");
    }
    expect
      .soft(await office.json(arrangements))
      .toMatchObject([{ id: arrangement.id, verseOrder: validOrder }]);
    const original = await office.call(path + "/file");
    expect(Buffer.from(await original.arrayBuffer())).toEqual(source);

    const download = await office.call(arrangementPath + "/songbeamer.sng");
    expect(download.status).toBe(200);
    const exported = await download.text();
    expect
      .soft(exported)
      .toBe(
        "#Title=Marker-Aliase\n#VerseOrder=X,$$m=[<b>Echo</b>],$$M=$$M=X\n" +
          lyrics,
      );
    const reimported = await upload(Buffer.from(exported));
    expect(await office.json("/api/songs/" + reimported.id)).toMatchObject({
      originalVerseOrder: [
        { label: "X", position: 1 },
        { label: "$$m=[<b>Echo</b>]", position: 3 },
        { label: "$$M=$$M=X", position: 2 },
      ],
    });
  });

  it("exportiert die gewählte Versfolge als SNG und COL mit den jeweiligen Leserechten", async () => {
    const source = Buffer.from(
      "#Title=Export Lied\r\n#VERSEORDER=Vers 1\r\n#Chords=AQID\r\n#vErSeOrDeR=Vers 2,Vers 1\r\n---\r\nVers 1\r\nGrüße\r\n\r\n---\r\nVers 2\r\n#VerseOrder=Textzeile\r\n---\r\n$$M=[König\x92s Ruf]\r\nWiederholung\r\n",
      "latin1",
    );
    const upload = new FormData();
    upload.set("file", new Blob([new Uint8Array(source)]), "Export.sng");
    const song = await office.add("/api/songs", upload);
    const path = "/api/songs/" + song.id;
    const metadata = {
      name: "Band",
      defaultKey: "C",
      songBeamerVariant: "Band's Version.sng",
    };
    const arrangement = await office.add(path + "/arrangements", {
      ...metadata,
      verseOrder: ["Vers 2", "[König’s Ruf]", "Vers 2"],
    });
    const asset = path + "/arrangements/" + arrangement.id + "/songbeamer.sng";
    expect((await client().call(asset)).status).toBe(401);

    const reader = await person("NurLiedlesen");
    const noAccess = await person("KeinLiedlesen");
    const singers = await group("Nur Liedtexte", "USER");
    await member(singers.id, reader.id, requireFixture(singers.roles[0]).id);
    await grant(singers.id, "song.read");
    const viewer = { "x-simulate-person": reader.id };
    const unauthorized = { "x-simulate-person": noAccess.id };
    expect(
      (await office.call(asset, "GET", undefined, unauthorized)).status,
    ).toBe(403);
    expect(
      (
        await office.call(
          asset.replace(song.id, randomUUID()),
          "GET",
          undefined,
          viewer,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await office.call(
          path + "/arrangements/" + arrangement.id,
          "PATCH",
          metadata,
          viewer,
        )
      ).status,
    ).toBe(403);
    const download = await office.call(asset, "GET", undefined, viewer);
    expect(download.status).toBe(200);
    expect(download.headers.get("content-disposition")).toContain(
      `arrangement-${arrangement.id}.sng`,
    );
    const exported = await download.text();
    const [header, lyrics] = exported.split("\r\n---\r\n", 2);
    expect(header).toBe(
      "#Title=Export Lied\r\n#Chords=AQID\r\n#VerseOrder=Vers 2,[König’s Ruf],Vers 2",
    );
    expect(lyrics).toBe("Vers 1\r\nGrüße\r\n");
    expect(exported).toContain("#VerseOrder=Textzeile\r\n");
    expect(
      Buffer.from(await (await office.call(path + "/file")).arrayBuffer()),
    ).toEqual(source);

    const campus = await office.add("/api/admin/directory/campuses", {
      name: "SongBeamer Export",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "SongBeamer Export",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "SongBeamer Export",
      campusId: campus.id,
      room: "Saal",
    });
    const event = await office.add("/api/events", {
      title: "SongBeamer Export",
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    const planner = await person("NurAblauflesen");
    const planning = await group("Nur Exportablauf", "USER");
    await member(planning.id, planner.id, requireFixture(planning.roles[0]).id);
    await grant(planning.id, "agenda.read", "EVENT_GROUP", eventGroup.id);
    const planViewer = { "x-simulate-person": planner.id };
    const plan = "/api/events/" + event.id + "/agenda";
    const col = plan + "/songbeamer.col";
    const linked = plan + "/arrangements/" + arrangement.id + "/songbeamer.sng";
    const point = {
      id: randomUUID(),
      title: "Lied",
      duration: 5,
      notes: "",
      tasks: [],
      song: {
        id: song.id,
        arrangement: "",
        arrangementId: arrangement.id,
        key: "C",
      },
    };
    await office.json(plan, "PATCH", { revision: 0, items: [point] });
    expect(
      (await office.call(linked, "GET", undefined, planViewer)).status,
    ).toBe(200);
    expect(
      (await office.call(asset, "GET", undefined, planViewer)).status,
    ).toBe(403);
    expect((await client().call(linked)).status).toBe(401);
    expect((await office.call(linked, "GET", undefined, viewer)).status).toBe(
      403,
    );
    expect(
      (
        await office.call(
          linked.replace(arrangement.id, randomUUID()),
          "GET",
          undefined,
          planViewer,
        )
      ).status,
    ).toBe(403);
    expect((await office.call(col, "GET", undefined, viewer)).status).toBe(403);
    const foreignGroup = await office.add("/api/event-groups", {
      name: "Fremder SongBeamer Export",
      campusId: campus.id,
    });
    const foreignEvent = await office.add("/api/events", {
      title: "Fremder SongBeamer Export",
      eventGroupId: foreignGroup.id,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    await office.json(plan.replace(event.id, foreignEvent.id), "PATCH", {
      revision: 0,
      items: [point],
    });
    for (const route of [linked, col]) {
      expect(
        (
          await office.call(
            route.replace(event.id, foreignEvent.id),
            "GET",
            undefined,
            planViewer,
          )
        ).status,
      ).toBe(403);
    }
    const schedule = await (
      await office.call(col, "GET", undefined, planViewer)
    ).text();
    expect(schedule).toContain("FileName = 'Band''s Version.sng'");
    expect(schedule).toContain(
      "VerseOrder = 'Vers 2,[K'#246'nig'#8217's Ruf],Vers 2'",
    );

    await office.json(path + "/arrangements/" + arrangement.id, "PATCH", {
      ...metadata,
      verseOrder: [],
    });
    await office.json(
      path + "/arrangements/" + arrangement.id + "/archive",
      "PATCH",
    );
    const cleared = await (
      await office.call(linked, "GET", undefined, planViewer)
    ).text();
    expect(cleared).toBe(
      exported.replace("#VerseOrder=Vers 2,[König’s Ruf],Vers 2\r\n", ""),
    );
    const clearedSchedule = await (
      await office.call(col, "GET", undefined, planViewer)
    ).text();
    expect(clearedSchedule).not.toContain("VerseOrder =");
    expect(clearedSchedule).toContain(
      `FileName = 'arrangement-${arrangement.id}.sng'`,
    );
  });
});

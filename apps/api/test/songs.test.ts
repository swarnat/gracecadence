import { requireFixture } from "../../../tests/fixture";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { apiTest } from "./support/api";

const { env, office, client, login, person, group, member, grant, invite } =
  apiTest();

describe("Lieddatenbank", () => {
  it("importiert SongBeamer-Dateien, durchsucht den Liedtext und exportiert die Originalbytes", async () => {
    const source = new TextEncoder().encode(
      "\uFEFF#LangCount=1\r\n#Title=Macht hoch die Tür\r\n#Author=Georg Weissel\r\n#Melody=Halle 1704\r\n#Chords=NSwxLEQ=\r\n---\r\nVers 1\r\nEin König aller Königreich\r\n",
    );
    const upload = () => {
      const data = new FormData();
      data.set("file", new Blob([source]), "Macht hoch die Tür.sng");
      return data;
    };
    const imports = await Promise.all(
      [upload(), upload()].map((file) =>
        office.add<{ id: string; title: string; fileName: string }>(
          "/api/songs",
          file,
        ),
      ),
    );
    const [first, duplicate] = imports;
    assert(first && duplicate);
    expect(duplicate.id).toBe(first.id);
    expect(first).toMatchObject({
      title: "Macht hoch die Tür",
      fileName: "Macht hoch die Tür.sng",
    });
    expect(await office.add("/api/songs", upload())).toMatchObject({
      id: first.id,
    });
    const search = await office.json<{ items: { id: string }[] }>(
      "/api/songs?q=" + encodeURIComponent("KÖNIGREICH"),
    );
    expect(search.items.map((song) => song.id)).toEqual([first.id]);
    expect(await office.json("/api/songs/" + first.id)).toMatchObject({
      author: "Georg Weissel",
      melody: "Halle 1704",
      lyrics: "Vers 1\nEin König aller Königreich",
    });
    const download = await office.call("/api/songs/" + first.id + "/file");
    expect(download.status).toBe(200);
    expect(download.headers.get("content-disposition")).toContain(
      "T%C3%BCr.sng",
    );
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(source);
    expect(
      (await client().call("/api/songs/" + first.id + "/file")).status,
    ).toBe(401);
  });

  it("speichert Links und Schlagworte und leitet SongSelect aus der CCLI-Nummer ab", async () => {
    const upload = (title: string, header = "") => {
      const data = new FormData();
      data.set(
        "file",
        new Blob([`#Title=${title}\r\n${header}---\r\nVers 1\r\n${title}`]),
        `${title}.sng`,
      );
      return data;
    };
    type Detail = {
      id: string;
      ccli: string | null;
      songSelectUrl: string | null;
      songSelectLink: string | null;
      youtubeUrl: string | null;
      tags: { id: string; name: string }[];
    };
    const first = await office.add<{ id: string }>(
      "/api/songs",
      upload("Schlagwortlied", "#CCLI=7138371\r\n"),
    );
    const second = await office.add<{ id: string }>(
      "/api/songs",
      upload("Zweites Schlagwortlied"),
    );
    expect(await office.json<Detail>("/api/songs/" + first.id)).toMatchObject({
      ccli: "7138371",
      songSelectUrl: null,
      songSelectLink: "https://songselect.ccli.com/songs/7138371/",
      tags: [],
    });
    const details = (id: string) => "/api/songs/" + id + "/details";
    const body = {
      youtubeUrl: "https://youtu.be/abc",
      spotifyUrl: null,
      songSelectUrl: null,
      tags: ["Lobpreis", "lobpreis", "Advent"],
    };
    expect((await client().call(details(first.id), "PUT", body)).status).toBe(
      401,
    );
    expect(
      (
        await office.call(details(first.id), "PUT", {
          ...body,
          youtubeUrl: "https://example.com/watch",
        })
      ).status,
    ).toBe(400);
    const saved = await office.json<Detail>(details(first.id), "PUT", body);
    expect(saved).toMatchObject({
      youtubeUrl: "https://youtu.be/abc",
      songSelectLink: "https://songselect.ccli.com/songs/7138371/",
    });
    expect(saved.tags.map(({ name }) => name)).toEqual(["Advent", "Lobpreis"]);
    const lobpreis = saved.tags.find(({ name }) => name === "Lobpreis");
    assert(lobpreis);
    const other = await office.json<Detail>(details(second.id), "PUT", {
      ...body,
      youtubeUrl: null,
      songSelectUrl: "https://songselect.ccli.com/songs/1234/",
      tags: ["LOBPREIS"],
    });
    expect(other.tags).toEqual([lobpreis]);
    expect(other.songSelectLink).toBe(
      "https://songselect.ccli.com/songs/1234/",
    );

    const tagged = await office.json<{
      items: { id: string; tags: { name: string }[] }[];
    }>("/api/songs?tag=" + lobpreis.id);
    expect(tagged.items.map(({ id }) => id).sort()).toEqual(
      [first.id, second.id].sort(),
    );
    expect(
      (
        await office.json<{ items: { id: string }[] }>(
          "/api/songs?q=" +
            encodeURIComponent("Zweites") +
            "&tag=" +
            lobpreis.id,
        )
      ).items.map(({ id }) => id),
    ).toEqual([second.id]);

    await office.json(details(first.id), "PUT", { ...body, tags: [] });
    const names = (
      await office.json<{ name: string }[]>("/api/songs/tags")
    ).map(({ name }) => name);
    expect(names).toContain("Lobpreis");
    expect(names).not.toContain("Advent");

    const restored = await office.json<Detail>(details(first.id), "PUT", {
      ...body,
      tags: ["advent"],
    });
    expect(restored.tags).toEqual(
      saved.tags.filter(({ name }) => name === "Advent"),
    );
    expect(
      await env.db.songTagAssignment.count({ where: { songId: first.id } }),
    ).toBe(2);

    // Songs are never deleted through the API; the foreign key still cleans up.
    await env.db.songArrangement.deleteMany({ where: { songId: second.id } });
    await env.db.song.delete({ where: { id: second.id } });
    expect(
      await env.db.songTagAssignment.count({ where: { songId: second.id } }),
    ).toBe(0);
    const remaining = await office.json<{ items: { id: string }[] }>(
      "/api/songs?tag=" + lobpreis.id,
    );
    expect(remaining.items).toEqual([]);
  });

  it("findet deutsche Liedzeilen ohne Akzente und mit Tippfehlern in 5000 Testliedern", async () => {
    const lyricMatch = randomUUID();
    const titleMatch = randomUUID();
    await env.db.$executeRaw`
      INSERT INTO "Song" (id, digest, "fileName", title, author, melody, lyrics, content)
      SELECT 'm4-song-' || n, 'm4-digest-' || n, 'Test.sng', 'Testlied ' || n, '', '',
             'Strophe ' || n || ' Dunkelheit vergeht im Morgentau', ''::bytea
        FROM generate_series(1, 5000) AS n
    `;
    await env.db.song.createMany({
      data: [
        {
          id: lyricMatch,
          digest: lyricMatch,
          fileName: "Strophe.sng",
          title: "A Liedtitel",
          lyrics:
            "Strophe 1\nFröhlich blüht der Garten\nStrophe 2\nAller Augen warten",
        },
        {
          id: titleMatch,
          digest: titleMatch,
          fileName: "Titel.sng",
          title: "Fröhlich blüht der Garten",
          lyrics: "Ein anderer Text",
        },
      ].map((song) => ({
        ...song,
        author: "",
        melody: "",
        content: new Uint8Array(),
      })),
    });
    const search = (q: string, browser = office) =>
      browser.call("/api/songs?q=" + encodeURIComponent(q));
    const withoutAccent = await search("frohlich bluht der garten");
    expect(withoutAccent.status).toBe(200);
    expect(
      ((await withoutAccent.json()) as { items: { id: string }[] }).items.map(
        ({ id }) => id,
      ),
    ).toEqual([titleMatch, lyricMatch]);

    const started = performance.now();
    const typo = await search("frohlich bluht der gartn");
    expect(typo.status).toBe(200);
    expect(
      ((await typo.json()) as { items: { id: string }[] }).items.map(
        ({ id }) => id,
      ),
    ).toEqual([titleMatch, lyricMatch]);
    expect(performance.now() - started).toBeLessThan(200);
    expect((await search("frohlich", client())).status).toBe(401);

    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Liedsuchtest-Standort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Liedsuchtest-Eventgruppe",
      campusId: campus.id,
    });
    const scoped = await group("Liedsuchtest-Rechte", "USER");
    const user = await person("Liedsuchtest");
    await member(scoped.id, user.id, requireFixture(scoped.roles[0]).id);
    await invite(user.id, "liedsuchtest@example.test");
    const signedIn = await login("liedsuchtest@example.test");
    expect((await search("frohlich", signedIn)).status).toBe(403);
    await grant(scoped.id, "song.read", "EVENT_GROUP", eventGroup.id);
    expect((await search("frohlich", signedIn)).status).toBe(403);
  });
});

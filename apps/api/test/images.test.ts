import { readdir, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type {
  Image,
  ImageGroupOption,
  ImagePage,
} from "@gemeinde/contracts/images";
import { paragraphs } from "@gemeinde/contracts/rich-text";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import type { Client } from "./support/http-client";

const { env, office, login, person, group, member, grant, invite } = apiTest();
const base = "/api/images";
const orange = { r: 240, g: 120, b: 20 };

/** A photo of 3000×1000 pixels that a phone stored on its side. */
let photo: Buffer;
beforeAll(async () => {
  photo = await sharp({
    create: { width: 3000, height: 1000, channels: 3, background: orange },
  })
    .withMetadata({ orientation: 6 })
    .withExifMerge({
      IFD0: { Model: "Geheimtelefon" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 0/1 0/1" },
    })
    .jpeg()
    .toBuffer();
});

function form(
  content: Uint8Array,
  name: string,
  fields: Record<string, string>,
) {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  body.set("image", new Blob([Uint8Array.from(content)]), name);
  return body;
}
const send = (
  client: Client,
  groupId: string,
  content: Uint8Array = photo,
  fields = {},
) =>
  client.call(
    base,
    "POST",
    form(content, "Probe im Mai.jpg", { groupId, ...fields }),
  );
async function upload(client: Client, groupId: string, fields = {}) {
  const response = await send(client, groupId, photo, fields);
  expect(response.status).toBe(201);
  return ((await response.json()) as { id: string }).id;
}
const list = (client: Client, groupId: string, folderId?: string) =>
  client.json<ImagePage>(
    `${base}?groupId=${groupId}` + (folderId ? "&folderId=" + folderId : ""),
  );
const file = (client: Client, id: string, query = "", headers?: HeadersInit) =>
  client.call(`${base}/${id}/file${query}`, "GET", undefined, headers);
/** The names of the stored files of an image. */
const stored = (id: string) =>
  readdir(join(env.filesDirectory, "images", id.slice(0, 2))).then((names) =>
    names.filter((name) => name.startsWith(id)),
  );

/** Signs in somebody with the rights for one group. */
async function editorOf(groupId: string, name: string, rights: string[]) {
  const email = name.toLowerCase() + "@example.test";
  const { id } = await person(name, email);
  const users = await group("Rechte " + name, "USER");
  await member(users.id, id, requireFixture(users.roles[0]).id);
  for (const right of rights) await grant(users.id, right, "GROUP", groupId);
  await invite(id, email);
  return login(email);
}

describe("Bilder einer Gruppe", () => {
  it("speichert verkleinerte Fassungen ohne versteckte Angaben", async () => {
    const music = await group("Musik Bilder");
    const id = await upload(office, music.id);
    const { images, canEdit } = await list(office, music.id);
    expect(canEdit).toBe(true);
    // Upright and at most 2048 pixels long.
    expect(images).toEqual([
      expect.objectContaining({
        id,
        name: "Probe im Mai",
        folderId: null,
        width: 683,
        height: 2048,
      }) as Image,
    ]);

    const large = await file(office, id);
    expect(large.headers.get("content-type")).toBe("image/webp");
    expect(large.headers.get("cache-control")).toBe("private, no-cache");
    const content = Buffer.from(await large.arrayBuffer());
    const found = await sharp(content).metadata();
    expect(found).toMatchObject({ format: "webp", width: 683, height: 2048 });
    expect(found.exif).toBeUndefined();
    expect(content.includes("Geheimtelefon")).toBe(false);
    const small = await file(office, id, "?size=small");
    expect(
      await sharp(Buffer.from(await small.arrayBuffer())).metadata(),
    ).toMatchObject({ width: 213, height: 640 });

    const again = await file(office, id, "", {
      "if-none-match": requireFixture(large.headers.get("etag")),
    });
    expect(again.status).toBe(304);
  });

  it("nimmt nur lesbare Bilder in erlaubten Formaten an", async () => {
    const { id: groupId } = await group("Musik Formate");
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
    const gif = await sharp(photo).resize(20).gif().toBuffer();
    for (const content of [
      Buffer.from("kein Bild"),
      Buffer.from(svg),
      gif,
      photo.subarray(0, 200),
    ])
      expect((await send(office, groupId, content)).status).toBe(400);
    for (const content of [
      await sharp(photo).resize(20).png().toBuffer(),
      await sharp(photo).resize(20).webp().toBuffer(),
    ])
      expect((await send(office, groupId, content)).status).toBe(201);
    const huge = Buffer.alloc(15 * 1024 * 1024 + 1);
    expect((await send(office, groupId, huge)).status).toBe(413);
  });

  it("sortiert Bilder in Ordner der eigenen Gruppe", async () => {
    const music = await group("Musik Ordner");
    const youth = await group("Jugend Ordner");
    const folder = (name: string, groupId = music.id) =>
      office.call(base + "/folders", "POST", { groupId, name });
    const { id: folderId } = (await (await folder("Konzert")).json()) as {
      id: string;
    };
    expect((await folder("Konzert")).status).toBe(409);
    const foreign = (await (await folder("Fremd", youth.id)).json()) as {
      id: string;
    };

    const id = await upload(office, music.id, { folderId });
    expect((await list(office, music.id)).images).toEqual([]);
    const { images, folders } = await list(office, music.id, folderId);
    expect(images).toHaveLength(1);
    expect(folders).toEqual([{ id: folderId, name: "Konzert", images: 1 }]);
    expect(
      (await send(office, music.id, photo, { folderId: foreign.id })).status,
    ).toBe(404);

    const move = (target: string | null) =>
      office.call(`${base}/${id}`, "PATCH", { name: "Chor", folderId: target });
    const removeFolder = () =>
      office.call(`${base}/folders/${folderId}`, "DELETE");
    expect((await move(foreign.id)).status).toBe(404);
    expect((await removeFolder()).status).toBe(409);
    expect((await move(null)).status).toBe(200);
    expect((await list(office, music.id)).images[0]).toMatchObject({
      name: "Chor",
    });
    const renamed = await office.call(`${base}/folders/${folderId}`, "PATCH", {
      name: "Auftritt",
    });
    expect(renamed.status).toBe(200);
    expect((await removeFolder()).status).toBe(200);
    expect((await list(office, music.id)).folders).toEqual([]);
  });

  it("öffnet Bilder nur mit Rechten für die Gruppe", async () => {
    const music = await group("Musik Bilderrechte");
    const youth = await group("Jugend Bilderrechte");
    const [own, foreign] = [
      await upload(office, music.id),
      await upload(office, youth.id),
    ];
    const writer = await editorOf(music.id, "Bildredaktion", ["post.edit"]);
    const publisher = await editorOf(music.id, "Bildfreigabe", [
      "post.publish",
    ]);
    const outsider = await editorOf(youth.id, "Bildfremd", ["post.read"]);

    expect((await file(writer, own)).status).toBe(200);
    expect((await file(writer, foreign)).status).toBe(404);
    expect((await send(writer, youth.id)).status).toBe(404);
    expect((await file(publisher, own)).status).toBe(200);
    expect((await list(publisher, music.id)).canEdit).toBe(false);
    expect((await send(publisher, music.id)).status).toBe(403);
    expect((await publisher.call(`${base}/${own}`, "DELETE")).status).toBe(403);
    for (const id of [own, foreign])
      expect((await file(outsider, id)).status).toBe(404);
    expect((await outsider.call(`${base}?groupId=${youth.id}`)).status).toBe(
      404,
    );
    expect((await fetch(`${env.url}${base}/${own}/file`)).status).toBe(401);
  });

  it("nennt Gruppen mit sichtbaren Bildern, auch beendete", async () => {
    const ended = await group("Musik Beendet");
    const empty = await group("Jugend Beendet");
    await upload(office, ended.id);
    const publisher = await editorOf(ended.id, "Bildauswahl", ["post.publish"]);
    const { typeId } = await env.db.group.findUniqueOrThrow({
      where: { id: ended.id },
    });
    for (const { id, name } of [
      { id: ended.id, name: "Musik Beendet" },
      { id: empty.id, name: "Jugend Beendet" },
    ])
      await office.json("/api/groups/" + id, "PATCH", {
        name,
        typeId,
        state: "ENDED",
      });
    const groups = (client: Client) =>
      client.json<ImageGroupOption[]>(base + "/groups");
    expect(await groups(publisher)).toEqual([
      { id: ended.id, name: "Musik Beendet" },
    ]);
    const names = (await groups(office)).map(({ name }) => name);
    expect(names).toContain("Musik Beendet");
    expect(names).not.toContain("Jugend Beendet");
  });

  it("löscht Bilder mit Dateien und Namen im Audit-Log", async () => {
    const music = await group("Musik Bilder löschen");
    const id = await upload(office, music.id);
    await office.call(`${base}/${id}`, "PATCH", {
      name: "Familie Mustermann",
      folderId: null,
    });
    expect(await stored(id)).toHaveLength(2);
    expect((await office.call(`${base}/${id}`, "DELETE")).status).toBe(200);
    expect(await stored(id)).toEqual([]);
    expect((await file(office, id)).status).toBe(404);
    const log = JSON.stringify(
      await env.db.auditLog.findMany({ where: { recordId: id } }),
    );
    expect(log).toContain(id);
    expect(log).not.toContain("Mustermann");
  });

  it("entfernt täglich Dateien ohne Bild", async () => {
    const music = await group("Musik Aufräumen");
    const kept = await upload(office, music.id);
    const directory = join(env.filesDirectory, "images", kept.slice(0, 2));
    const orphan = kept.slice(0, 2) + "000000-0000-4000-8000-000000000000";
    const fresh = kept.slice(0, 2) + "000000-0000-4000-8000-000000000001";
    const yesterday = new Date(Date.now() - 25 * 60 * 60 * 1000);
    for (const id of [orphan, fresh])
      await writeFile(join(directory, id + ".large.webp"), "x");
    for (const name of [
      orphan + ".large.webp",
      kept + ".large.webp",
      kept + ".small.webp",
    ])
      await utimes(join(directory, name), yesterday, yesterday);

    await runDailyJob(env.databaseUrl, "gemeinde-image-cleanup");
    expect(await stored(orphan)).toEqual([]);
    expect(await stored(fresh)).toHaveLength(1);
    expect(await stored(kept)).toHaveLength(2);
  });

  it("zeigt Bilder eines Beitrags allen, die ihn lesen", async () => {
    const [music, youth] = [
      await group("Musik Beitragsbild"),
      await group("Jugend Beitragsbild"),
    ];
    const email = "beitragsbild@example.test";
    const { id: personId } = await person("Beitragsbild", email);
    await member(music.id, personId, requireFixture(music.roles[0]).id);
    await invite(personId, email);
    const reader = await login(email);
    const [id, unused] = [
      await upload(office, music.id),
      await upload(office, music.id),
    ];
    const text = (...ids: string[]) => ({
      type: "doc",
      content: [
        ...paragraphs("Schaut").content,
        {
          type: "gallery",
          attrs: { images: ids.map((imageId) => ({ imageId, alt: "" })) },
        },
      ],
    });
    const post = (groupId: string, ...ids: string[]) =>
      office.call("/api/posts", "POST", {
        groupId,
        title: "Konzertbilder",
        text: text(...ids),
        roleIds: [],
      });
    // Images of another group stay there.
    expect((await post(youth.id, id)).status).toBe(400);
    const created = await post(music.id, id);
    expect(created.status).toBe(201);
    const { id: postId } = (await created.json()) as { id: string };
    const status = async (image: string) => (await file(reader, image)).status;
    const change = async (step: string, revision: number) =>
      (await office.call(`/api/posts/${postId}/${step}`, "PATCH", { revision }))
        .status;

    expect(await status(id)).toBe(404);
    expect(await change("publish", 0)).toBe(200);
    expect(await status(id)).toBe(200);
    expect(await status(unused)).toBe(404);
    // Seeing an image does not open the folder.
    expect((await reader.call(`${base}/${id}/uses`)).status).toBe(404);
    expect(await office.json(`${base}/${id}/uses`)).toMatchObject([
      { kind: "post", id: postId, title: "Konzertbilder", locked: false },
    ]);

    // Who may not change published posts may not take their images away.
    const helper = await editorOf(music.id, "Bildhilfe", ["post.edit"]);
    const remove = async (client: Client) =>
      (await client.call(`${base}/${id}`, "DELETE")).status;
    expect(await remove(helper)).toBe(409);
    expect(await change("archive", 1)).toBe(200);
    expect(await status(id)).toBe(404);
    expect(await remove(helper)).toBe(200);
    expect(await office.json(`/api/posts/${postId}`)).toMatchObject({
      title: "Konzertbilder",
    });
  });
});

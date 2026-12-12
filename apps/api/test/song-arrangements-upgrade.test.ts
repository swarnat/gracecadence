import { execFile } from "node:child_process";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { promisify } from "node:util";
import { PrismaClient } from "@prisma/client";
import { expect, it } from "vitest";
import { ADMIN, PASSWORD, startEnvironment } from "./environment";

const verseOrderMigration = "20261201104000_song_arrangement_verse_order";
const apiRoot = resolve(__dirname, "..");
const lyrics = "Vers 1\r\nHier ist Licht\r\n---\r\n$$M=[König’s Ruf]\r\nHör zu";
const order = "[König’s Ruf],Vers 1,[König’s Ruf]";
const document =
  "#Title=Bestandslied\r\n#VerseOrder=" + order + "\r\n---\r\n" + lyrics;
const songs = [
  Buffer.from("\uFEFF" + document, "utf16le").swap16(),
  Buffer.from(document.replaceAll("’", "\x92"), "latin1"),
].map((content) => ({
  id: randomUUID(),
  arrangementId: randomUUID(),
  content,
}));

async function deployPreviousSchema(url: string) {
  const snapshot = await mkdtemp(join(tmpdir(), "song-arrangements-upgrade-"));
  try {
    await cp(
      resolve(apiRoot, "prisma/schema.prisma"),
      join(snapshot, "schema.prisma"),
    );
    await cp(
      resolve(apiRoot, "prisma/migrations"),
      join(snapshot, "migrations"),
      {
        recursive: true,
        filter: (source) =>
          basename(source) < verseOrderMigration ||
          !/^\d{14}_/.test(basename(source)),
      },
    );
    await promisify(execFile)(
      process.execPath,
      [
        "node_modules/prisma/build/index.js",
        "migrate",
        "deploy",
        "--schema",
        join(snapshot, "schema.prisma"),
      ],
      { cwd: apiRoot, env: { ...process.env, DATABASE_URL: url } },
    );
  } finally {
    await rm(snapshot, { recursive: true, force: true });
  }
}

async function prepareDatabase(url: string) {
  await deployPreviousSchema(url);
  const db = new PrismaClient({ datasources: { db: { url } } });
  try {
    const columns = await db.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'SongArrangement' AND column_name = 'verseOrder'
    `;
    expect(columns).toEqual([]);
    for (const { id, arrangementId, content } of songs) {
      // Raw SQL, because the current client also expects later Song columns.
      await db.$executeRaw`
        INSERT INTO "Song" (id, digest, "fileName", title, author, melody, lyrics, content)
        VALUES (${id}, ${id}, 'Bestandslied.sng', 'Bestandslied', '', '',
                ${lyrics.replaceAll("\r\n", "\n")}, ${new Uint8Array(content)})
      `;
      await db.$executeRaw`
        INSERT INTO "SongArrangement" (id, "songId", name, "defaultKey", "songBeamerVariant")
        VALUES (${arrangementId}, ${id}, 'Bestandsfassung', 'F', 'Alt.sng')
      `;
    }
  } finally {
    await db.$disconnect();
  }
}

it("liest UTF-16- und Windows-1252-Bestandslieder nach dem Datenbankupgrade aus den Originalbytes", async () => {
  const env = await startEnvironment(prepareDatabase);
  try {
    const login = await fetch(env.url + "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: ADMIN, password: PASSWORD }),
    });
    expect(login.status).toBe(201);
    const cookie = login.headers.get("set-cookie")?.split(";", 1)[0];
    assert(cookie);
    const get = async (path: string) => {
      const response = await fetch(env.url + path, { headers: { cookie } });
      expect(response.status).toBe(200);
      return response;
    };
    for (const { id, arrangementId, content } of songs) {
      const path = "/api/songs/" + id;
      expect(await (await get(path)).json()).toMatchObject({
        sections: [
          { label: "Vers 1", text: "Hier ist Licht" },
          { label: "[König’s Ruf]", text: "Hör zu" },
        ],
        originalVerseOrder: [
          { label: "[König’s Ruf]", position: 2 },
          { label: "Vers 1", position: 1 },
          { label: "[König’s Ruf]", position: 2 },
        ],
      });
      expect(await (await get(path + "/arrangements")).json()).toMatchObject([
        { id: arrangementId, name: "Bestandsfassung", verseOrder: null },
      ]);
      const exported = await get(
        `${path}/arrangements/${arrangementId}/songbeamer.sng`,
      );
      expect(await exported.text()).toBe(
        "#Title=Bestandslied\r\n---\r\n" + lyrics,
      );
      expect(
        Buffer.from(await (await get(path + "/file")).arrayBuffer()),
      ).toEqual(content);
    }
  } finally {
    await env.stop();
  }
});

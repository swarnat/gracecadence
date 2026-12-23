import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { Database } from "../src/database";
import { announcementCleanup } from "../src/infrastructure/announcements/use-cases";
import type { Mail } from "../src/mail";
import { dateObject, dayOf } from "../src/primitives";
import { coverFixture } from "./document-fixtures";
import { apiTest } from "./support/api";
import type { Client } from "./support/http-client";

const { env, office, client, login, person, group, member, grant, invite } =
  apiTest();
const run = promisify(execFile);

type Item = { id: string; fileName: string; deleteOn: string };
const path = "/api/announcements";
const day = (offset: number) =>
  dayOf(new Date(Date.now() + offset * 86_400_000));

let directory: string;
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "abkuendigungen-test-"));
});
afterAll(() => rm(directory, { recursive: true, force: true }));

function form(content: Buffer, deleteOn: string, name = "bild.png") {
  const body = new FormData();
  body.set("deleteOn", deleteOn);
  body.set("image", new Blob([Uint8Array.from(content)]), name);
  return body;
}
const upload = (
  user: Client,
  content: Buffer,
  deleteOn: string,
  name?: string,
) => user.add<Item>(path, form(content, deleteOn, name));

/** A 400×200 JPG, red on the left and blue on the right, turned by EXIF. */
async function turnedPhoto() {
  const file = join(directory, "foto.jpg");
  await run("ffmpeg", [
    ...["-v", "error", "-y", "-f", "lavfi", "-i", "color=red:s=400x200"],
    ...["-vf", "drawbox=x=200:color=blue:t=fill", "-frames:v", "1", file],
  ]);
  const photo = await readFile(file);
  // "Exif", big-endian TIFF, one entry: orientation 6 (turn clockwise).
  const exif = Buffer.from(
    "ffe10022457869660000" +
      "4d4d002a00000008" +
      "0001" +
      "011200030000000100060000" +
      "00000000",
    "hex",
  );
  exif.writeUInt16BE(exif.length - 2, 2);
  return Buffer.concat([photo.subarray(0, 2), exif, photo.subarray(2)]);
}

/** The colour of one pixel in the slide that starts at `second`. */
async function pixel(file: string, second: number, x: number, y: number) {
  const { stdout } = await run(
    "ffmpeg",
    [
      ...["-v", "error", "-ss", String(second), "-i", file, "-frames:v", "1"],
      ...["-vf", `format=rgb24,crop=1:1:${x}:${y}`, "-f", "rawvideo", "-"],
    ],
    { encoding: "buffer" },
  );
  return [...stdout].map((value) => Math.round(value / 255));
}

/** A person whose account holds only the given rights. */
async function account(name: string, permissions: string[]) {
  const email = name.toLowerCase() + "@example.test";
  const { id } = await person(name, email);
  const users = await group("Abkündigungen " + name, "USER");
  await member(users.id, id, requireFixture(users.roles[0]).id);
  for (const permission of permissions) await grant(users.id, permission);
  await invite(id, email);
  return login(email);
}

describe("Abkündigungen", () => {
  it("erzeugt aus den gewählten Bildern ein 1080p-Video mit einem Frame je Slide", async () => {
    const photo = await upload(office, await turnedPhoto(), day(3), "foto.jpg");
    const logo = await upload(office, coverFixture(512), day(0));
    const skipped = await upload(office, coverFixture(192), day(3));
    const listed = await office.json<Item[]>(path);
    expect(listed.map(({ id }) => id)).toEqual([photo.id, logo.id, skipped.id]);
    expect(photo).toEqual({
      id: photo.id,
      fileName: "foto.jpg",
      deleteOn: day(3),
    });

    const response = await office.call(path + "/video", "POST", {
      announcementIds: [logo.id, photo.id],
      secondsPerSlide: 4,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("video/mp4");
    expect(response.headers.get("content-disposition")).toContain("attachment");
    const file = join(directory, "video.mp4");
    await writeFile(file, Buffer.from(await response.arrayBuffer()));
    const { stdout } = await run("ffprobe", [
      ...["-v", "error", "-count_frames", "-of", "json", "-show_streams"],
      ...["-show_entries", "format=duration", file],
    ]);
    const probe = JSON.parse(stdout) as {
      streams: Record<string, unknown>[];
      format: { duration: string };
    };
    expect(probe.streams).toHaveLength(1);
    expect(probe.streams[0]).toMatchObject({
      codec_name: "h264",
      width: 1920,
      height: 1080,
      pix_fmt: "yuv420p",
      nb_read_frames: "3",
    });
    expect(Number(probe.format.duration)).toBeCloseTo(8, 1);
    // The turned photo is upright: red on top, blue below, black at the sides.
    expect(await pixel(file, 0, 960, 200)).toEqual([1, 0, 0]);
    expect(await pixel(file, 0, 960, 900)).toEqual([0, 0, 1]);
    expect(await pixel(file, 0, 100, 540)).toEqual([0, 0, 0]);
    for (const { id } of listed) await office.json(path + "/" + id, "DELETE");
  });

  it("trennt Verwalten und Herunterladen", async () => {
    const manager = await account("Abkverwaltung", ["announcement.manage"]);
    const downloader = await account("Abkdownload", ["announcement.download"]);
    const outsider = await account("Abkohne", ["document.manage"]);
    const item = await upload(manager, coverFixture(192), day(1));
    const video = { announcementIds: [item.id], secondsPerSlide: 1 };
    const status = async (
      user: Client,
      route = "",
      method = "GET",
      body?: unknown,
    ) => (await user.call(path + route, method, body)).status;

    for (const reader of [manager, downloader]) {
      expect(await status(reader)).toBe(200);
      const image = await reader.call(path + "/" + item.id + "/image");
      expect(image.headers.get("content-type")).toBe("image/png");
      expect(image.headers.get("cache-control")).toBe("no-store");
      expect(Buffer.from(await image.arrayBuffer())).toEqual(coverFixture(192));
    }
    expect(await status(manager, "/video", "POST", video)).toBe(403);
    expect(await status(downloader, "/video", "POST", video)).toBe(200);
    expect(
      await status(downloader, "", "POST", form(coverFixture(192), day(1))),
    ).toBe(403);
    expect(await status(downloader, "/" + item.id, "DELETE")).toBe(403);
    expect(await status(outsider)).toBe(403);
    expect(await status(outsider, "/" + item.id + "/image")).toBe(403);
    expect(await status(client())).toBe(401);
    expect(await status(manager, "/" + item.id, "DELETE")).toBe(200);
  });

  it("weist ungültige Dateien und vergangene Tage ab", async () => {
    const status = async (content: Buffer, deleteOn: string) =>
      (await office.call(path, "POST", form(content, deleteOn))).status;
    expect(await status(Buffer.from("Textdatei"), day(1))).toBe(400);
    expect(await status(Buffer.alloc(10 * 1024 * 1024 + 1), day(1))).toBe(413);
    expect(await status(coverFixture(192), day(-1))).toBe(400);
    expect(await status(coverFixture(192), "bald")).toBe(400);

    // The header is intact, the picture data is not.
    const damaged = Buffer.from(coverFixture(192));
    damaged.fill(0, 33, damaged.length - 12);
    damaged.writeUInt32BE(damaged.length - 12 - 45, 33);
    damaged.write("IDAT", 37);
    const { id } = await upload(office, damaged, day(1), "defekt.png");
    const response = await office.call(path + "/video", "POST", {
      announcementIds: [id],
      secondsPerSlide: 1,
    });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain("defekt.png");
    await office.json(path + "/" + id, "DELETE");
  });

  it("löscht am Folgetag endgültig und behält nur die Angaben im Audit-Log", async () => {
    const store = (fileName: string, deleteOn: string) =>
      env.db.announcement.create({
        data: {
          fileName,
          deleteOn: dateObject(deleteOn),
          mediaType: "image/png",
          size: 192,
          content: coverFixture(192),
        },
      });
    const expired = await store("gestern.png", day(-1));
    const last = await store("heute.png", day(0));
    // Hidden at once, even before the cleanup has run.
    const names = (await office.json<Item[]>(path)).map(
      (item) => item.fileName,
    );
    expect(names).toContain("heute.png");
    expect(names).not.toContain("gestern.png");
    expect((await office.call(path + "/" + expired.id + "/image")).status).toBe(
      404,
    );

    vi.stubEnv("DATABASE_URL", env.databaseUrl);
    const db = new Database();
    try {
      const daily = vi.fn().mockResolvedValue(undefined);
      const mail = { dailyAnnouncementCleanup: daily } as unknown as Mail;
      await announcementCleanup(db, mail).onApplicationBootstrap();
      expect(daily).toHaveBeenCalledOnce();
      // Every other model stays protected against deletion.
      await expect(
        db.writeOwned("documents", null, (tx) =>
          tx.document.delete({ where: { id: expired.id } }),
        ),
      ).rejects.toThrow("Use archival for database records");
      await expect(
        db.writeOwned("announcements", null, (tx) =>
          tx.announcement.deleteMany(),
        ),
      ).rejects.toThrow("Use audited write operations");
      await expect(
        db.writeOwned("documents", null, (tx) =>
          tx.announcement.delete({ where: { id: last.id } }),
        ),
      ).rejects.toThrow("requires the announcements owner");
    } finally {
      await db.onApplicationShutdown();
      vi.unstubAllEnvs();
    }
    const left = await env.db.announcement.findMany({
      where: { id: { in: [expired.id, last.id] } },
      select: { id: true },
    });
    expect(left).toEqual([{ id: last.id }]);
    const [entry, ...others] = await env.db.auditLog.findMany({
      where: { recordId: expired.id },
    });
    expect(others).toEqual([]);
    expect(entry).toMatchObject({
      model: "Announcement",
      operation: "DELETE",
      actorId: null,
      after: null,
      before: { fileName: "gestern.png", size: 192 },
    });
    expect(entry?.before).not.toHaveProperty("content");
    await office.json(path + "/" + last.id, "DELETE");
  });
});

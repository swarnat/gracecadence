import { requireFixture } from "../../../tests/fixture";
import { defaultBundles } from "@gemeinde/shared";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Secret, TOTP } from "otpauth";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  ADMIN,
  PASSWORD,
  PASSWORD_MIN_LENGTH,
  startEnvironment,
} from "./environment";
import { linkFrom, mailText, matchingMail } from "./mailbox";
import { digest } from "../src/primitives";
import { Database } from "../src/database";
import { eventInclude } from "../src/event-view";
import { findAssignablePosition } from "../src/service-planning-store";
import { coverFixture, pdfFixture } from "./document-fixtures";

let env: Awaited<ReturnType<typeof startEnvironment>>;
type Client = ReturnType<typeof client>;
let office: Client;
const day = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Europe/Berlin",
}).format(new Date());
const futureStart = new Date(Date.now() + 3 * 86400000).toISOString();
const futureEnd = new Date(+new Date(futureStart) + 3600000).toISOString();

function client() {
  let cookie = "";
  async function call(
    path: string,
    method = "GET",
    body?: unknown,
    extra?: HeadersInit,
  ) {
    const headers = new Headers(extra);
    if (cookie) headers.set("cookie", cookie);
    const multipart = body instanceof FormData;
    if (body !== undefined && !multipart)
      headers.set("content-type", "application/json");
    const response = await fetch(env.url + path, {
      method,
      headers,
      body: multipart
        ? body
        : body === undefined
          ? undefined
          : JSON.stringify(body),
    });
    const session = response.headers.get("set-cookie");
    if (session?.startsWith("gemeinde_session="))
      cookie = session.split(";", 1)[0] ?? "";
    return response;
  }
  async function json<T>(
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<T> {
    const response = await call(path, method, body);
    const payload: unknown = await response.json();
    if (response.status === 500) console.error(env.logs());
    if (!response.ok)
      throw new Error(
        method +
          " " +
          path +
          " " +
          response.status +
          " " +
          JSON.stringify(payload),
      );
    return payload as T;
  }
  const add = <T extends { id: string } = { id: string }>(
    path: string,
    body: unknown,
  ) => json<T>(path, "POST", body);
  return { call, json, add };
}
async function login(email: string, password = PASSWORD, code?: string) {
  const browser = client();
  await browser.add("/api/auth/login", { email, password, code });
  return browser;
}
async function person(
  firstName: string,
  email = firstName.toLowerCase() + "@example.test",
  extra: object = {},
) {
  return office.add("/api/people", {
    firstName,
    lastName: "Integration",
    email,
    ...extra,
  });
}
async function groupType(purpose: "USER" | "TEAM") {
  const types =
    await office.json<
      { id: string; purpose: string; roles: { id: string; name: string }[] }[]
    >("/api/group-types");
  return requireFixture(types.find((type) => type.purpose === purpose));
}
async function group(
  name: string,
  purpose: "USER" | "TEAM" = "TEAM",
  extra: object = {},
) {
  const type = await groupType(purpose);
  return {
    ...(await office.add("/api/groups", {
      name,
      typeId: type.id,
      state: "ACTIVE",
      ...extra,
    })),
    roles: type.roles,
  };
}
async function member(
  groupId: string,
  personId: string,
  roleId: string,
  validFrom = day,
  state = "ACTIVE",
) {
  return office.add("/api/groups/" + groupId + "/members", {
    personId,
    roleId,
    validFrom,
    state,
  });
}
async function grant(
  recipientId: string,
  permission: string,
  scope = "GLOBAL",
  scopeId?: string,
  level?: number,
) {
  return office.add("/api/access/grants", {
    recipientId,
    permission,
    scope,
    scopeId,
    level,
  });
}
function tokenFrom(text: string) {
  return requireFixture(
    new URLSearchParams(new URL(linkFrom(text)).hash.slice(1)).get("token"),
  );
}
async function invite(id: string, email: string) {
  await office.add("/api/people/" + id + "/invitation", {});
  const token = tokenFrom(
    await mailText(env.mailUrl, email, "Einladung zur Gemeindeplanung"),
  );
  await client().add("/api/auth/accept-invitation", {
    token,
    password: PASSWORD,
  });
  return token;
}

beforeAll(async () => {
  env = await startEnvironment();
  office = await login(ADMIN);
});
beforeEach(async () => {
  // Every case shares this API process and client IP.
  await env.db.rateBucket.deleteMany();
});
afterAll(async () => {
  if (typeof env !== "undefined") await env.stop();
});

describe("API auf PostgreSQL und Mailpit", () => {
  it("erzwingt Dateneigentum und rollt gemeinsam genutzte Schreibtransaktionen zurück", async () => {
    vi.stubEnv("DATABASE_URL", env.databaseUrl);
    const db = new Database();
    const id = randomUUID();
    const data = { id, firstName: "Prisma", lastName: "Modultest" };
    try {
      await expect(
        db.writeOwned("people", null, async (tx) => {
          await tx.person.create({ data });
          const { settings } = tx;
          await settings.update({
            where: { id: "parish" },
            data: { name: "Fremder Schreibzugriff" },
          });
        }),
      ).rejects.toThrow(
        "Database write to Settings requires the administration owner",
      );
      expect(await env.db.person.findUnique({ where: { id } })).toBeNull();

      await expect(
        db.writeOwned("people", null, (tx) =>
          tx.person.create({
            data: {
              ...data,
              account: {
                create: {
                  email: "nested-model@example.test",
                  passwordHash: "fixture",
                },
              },
            },
          }),
        ),
      ).rejects.toThrow("Write relations of Person through their model owners");

      await expect(db.client.$queryRaw`SELECT 1`).rejects.toThrow(
        "Use a named database read",
      );
      await expect(
        db.writeOwned("people", null, (tx) => tx.$queryRawUnsafe("SELECT 1")),
      ).rejects.toThrow("reserved for the queue adapter");

      const originalSettings = await env.db.settings.findUniqueOrThrow({
        where: { id: "parish" },
      });
      await expect(
        db.writeOwned("people", null, async (tx) => {
          await db.joinOwnedWrite("administration", async (owned) => {
            await owned.settings.update({
              where: { id: "parish" },
              data: { name: "Gemeinsame Transaktion" },
            });
          });
          await tx.person.create({ data });
          throw new Error("Rollback der gemeinsamen Transaktion");
        }),
      ).rejects.toThrow("Rollback der gemeinsamen Transaktion");
      expect(await env.db.person.findUnique({ where: { id } })).toBeNull();
      expect(await env.db.auditLog.count({ where: { recordId: id } })).toBe(0);
      expect(
        await env.db.settings.findUnique({ where: { id: "parish" } }),
      ).toEqual(originalSettings);
    } finally {
      await db.onApplicationShutdown();
      vi.unstubAllEnvs();
    }
  });

  it("begrenzt vertrauliche Konto-, Mail- und Auditdaten auch in Prisma-Relationen", async () => {
    vi.stubEnv("DATABASE_URL", env.databaseUrl);
    const db = new Database();
    try {
      await expect(db.client.userAccount.count()).rejects.toThrow(
        "Database read of UserAccount requires the accounts owner",
      );
      await expect(db.client.outboundMail.count()).rejects.toThrow(
        "Database read of OutboundMail requires the mail owner",
      );
      await expect(db.client.auditLog.count()).rejects.toThrow(
        "Database read of AuditLog requires the audit owner",
      );
      await expect(
        db.readOwned("accounts", (tx) => tx.auditLog.count()),
      ).rejects.toThrow("Database read of AuditLog requires the audit owner");
      await expect(
        db.readOwned("audit", (tx) =>
          tx.auditLog.count({ where: { model: "Person" } }),
        ),
      ).resolves.toBeGreaterThan(0);
      await expect(
        db.readClient("groups").group.findFirst({
          select: {
            memberships: {
              select: {
                person: { select: { account: { select: { id: true } } } },
              },
            },
          },
        }),
      ).rejects.toThrow(
        "Database read of UserAccount requires the accounts owner",
      );
      await expect(
        db
          .readClient("people")
          .person.findMany({ where: { NOT: { account: null } } }),
      ).rejects.toThrow(
        "Database read of UserAccount requires the accounts owner",
      );
      await expect(
        db
          .readClient("people")
          .person.findMany({ orderBy: { tokens: { _count: "desc" } } }),
      ).rejects.toThrow(
        "Database read of AccountToken requires the accounts owner",
      );
      await expect(
        db.readClient("people").person.findMany({
          select: { _count: { select: { recovery: true } } },
        }),
      ).rejects.toThrow(
        "Database read of RecoveryCode requires the accounts owner",
      );
      await expect(
        db.readOwned("mail", (tx) => tx.session.count()),
      ).rejects.toThrow("Database read of Session requires the accounts owner");
      await expect(
        db.readOwned("accounts", (tx) =>
          tx.userAccount.findUnique({
            where: { email: ADMIN },
            select: { id: true },
          }),
        ),
      ).resolves.toEqual({ id: expect.any(String) as unknown });
      await expect(
        db.writeOwned("people", null, () =>
          db.readOwned("accounts", (tx) =>
            tx.person.create({
              data: { firstName: "Prisma", lastName: "Nur Lesen" },
            }),
          ),
        ),
      ).rejects.toThrow("Database read scopes cannot write");
      await expect(
        db.writeOwned("mail", null, () =>
          db.readOwned("mail", (tx) => tx.$queryRawUnsafe("SELECT 1")),
        ),
      ).rejects.toThrow("reserved for the queue adapter");
    } finally {
      await db.onApplicationShutdown();
      vi.unstubAllEnvs();
    }
  });

  it("beschränkt alle Modellabfragen auf den Eigentümer und freigegebene Lesemodelle", async () => {
    vi.stubEnv("DATABASE_URL", env.databaseUrl);
    const db = new Database();
    try {
      await expect(db.client.event.count()).rejects.toThrow(
        "Database read of Event requires the events owner",
      );
      await expect(
        db.readClient("events").documentFile.count(),
      ).rejects.toThrow(
        "Database read of DocumentFile requires the documents owner",
      );
      await expect(
        db.readClient("events").event.findMany({
          select: { customData: { select: { id: true } } },
        }),
      ).rejects.toThrow(
        "Database read of EventCustomData requires the event-data owner",
      );
      await expect(
        db.readClient("events").event.findMany({
          where: { customData: { typeId: null } },
        }),
      ).rejects.toThrow(
        "Database read of EventCustomData requires the event-data owner",
      );
      await expect(
        db.readClient("people").person.findMany({ include: { _count: true } }),
      ).rejects.toThrow(
        "Database read of AccountToken requires the accounts owner",
      );
      await expect(
        db.readOwned("events", (tx) =>
          tx.event.findUnique({ where: { id: randomUUID() } }).customData(),
        ),
      ).rejects.toThrow(
        "Database read of EventCustomData requires the event-data owner",
      );
      await expect(
        db.readClient("events").position.count(),
      ).resolves.toBeGreaterThanOrEqual(0);
      await expect(
        db.readClient("agenda").event.findMany({
          select: { appointment: { select: { venue: true } } },
        }),
      ).resolves.toEqual(expect.any(Array));
      await expect(
        db.readClient("events").event.findMany({ include: eventInclude }),
      ).resolves.toEqual(expect.any(Array));
      const planning = db.readClient("service-planning");
      await expect(
        planning.position.findMany({
          include: { event: { include: eventInclude } },
        }),
      ).rejects.toThrow(
        "Database read of AppointmentSeries requires the events owner",
      );
      await expect(
        findAssignablePosition(planning, randomUUID()),
      ).resolves.toBeNull();
      const readers = db.readClient("people");
      const id = randomUUID();
      await expect(
        db.writeOwned("people", null, async (tx) => {
          await tx.person.create({
            data: { id, firstName: "Prisma", lastName: "Lesesicht" },
          });
          await expect(
            readers.person.findUnique({ where: { id } }),
          ).resolves.toMatchObject({ id });
          throw new Error("Lesesicht zurückrollen");
        }),
      ).rejects.toThrow("Lesesicht zurückrollen");
      await expect(
        readers.person.findUnique({ where: { id } }),
      ).resolves.toBeNull();
    } finally {
      await db.onApplicationShutdown();
      vi.unstubAllEnvs();
    }
  });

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

  it("schützt Event- und Einzeltermin-Commands nach Eventgruppe und Standort", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Command-Standort",
    });
    const otherCampus = await office.add("/api/admin/directory/campuses", {
      name: "Anderer Command-Standort",
    });
    const permitted = await office.add("/api/event-groups", {
      name: "Command-Gruppe",
      campusId: campus.id,
    });
    const excluded = await office.add("/api/event-groups", {
      name: "Andere Command-Gruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Command-Raum",
      campusId: campus.id,
      room: "Saal",
    });
    const otherVenue = await office.add("/api/venues", {
      name: "Anderer Command-Raum",
      campusId: otherCampus.id,
      room: "Saal",
    });
    const scheduler = await person("Terminplanung");
    const editors = await group("Terminplanungsrechte", "USER");
    await member(editors.id, scheduler.id, requireFixture(editors.roles[0]).id);
    await grant(editors.id, "event.edit", "EVENT_GROUP", permitted.id);
    await grant(editors.id, "calendar.edit", "CAMPUS", campus.id);
    await grant(editors.id, "calendar.read", "CAMPUS", campus.id);
    await invite(scheduler.id, "terminplanung@example.test");
    const planner = await login("terminplanung@example.test");
    expect(await planner.json("/api/directory")).toMatchObject({
      campuses: [{ id: campus.id }],
      statuses: [],
    });
    const campusRoute = "/api/admin/directory/campuses/" + campus.id;
    expect((await planner.call("/api/admin/directory/campuses")).status).toBe(
      403,
    );
    expect(
      (await office.call(campusRoute, "PATCH", { archived: true })).status,
    ).toBe(409);
    expect(
      await env.db.campus.findUnique({ where: { id: campus.id } }),
    ).toMatchObject({ archivedAt: null });
    const schedule = {
      title: "Command-Event",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };

    expect(
      (
        await planner.call("/api/events", "POST", {
          ...schedule,
          eventGroupId: excluded.id,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await planner.call("/api/events", "POST", {
          ...schedule,
          eventGroupId: permitted.id,
          venueId: otherVenue.id,
        })
      ).status,
    ).toBe(404);
    const invalid = await planner.call("/api/events", "POST", {
      ...schedule,
      eventGroupId: permitted.id,
      endsAt: futureStart,
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: { message: "Das Ende muss nach dem Beginn liegen." },
    });

    const outside = await office.add<{
      id: string;
      appointment: { id: string };
    }>("/api/events", {
      ...schedule,
      eventGroupId: excluded.id,
    });
    const unauthorized = "/api/events/" + outside.id;
    expect((await planner.call(unauthorized, "PATCH", schedule)).status).toBe(
      403,
    );
    expect(
      (await planner.call(unauthorized + "/archive", "PATCH")).status,
    ).toBe(403);

    const event = await planner.add("/api/events", {
      ...schedule,
      eventGroupId: permitted.id,
    });
    const route = "/api/events/" + event.id;
    const period = new URLSearchParams({ from: futureStart, to: futureEnd });
    expect(await planner.json("/api/events?" + period.toString())).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: event.id, canOpen: true }),
        expect.objectContaining({ id: outside.id, canOpen: false }),
      ]),
    );
    expect((await planner.call(unauthorized)).status).toBe(403);
    expect(await planner.json(route)).toMatchObject({
      id: event.id,
      positions: [],
    });
    expect(
      await planner.json("/api/venues?eventGroupId=" + permitted.id),
    ).toEqual([expect.objectContaining({ id: venue.id })]);
    expect(
      (await planner.call("/api/venues?eventGroupId=" + excluded.id)).status,
    ).toBe(403);
    const invalidPeriod = new URLSearchParams({
      from: futureEnd,
      to: futureStart,
    });
    expect(
      (
        await planner.call(
          "/api/appointments?" +
            invalidPeriod.toString() +
            "&eventGroupId=" +
            permitted.id,
        )
      ).status,
    ).toBe(400);

    const groupRoute = "/api/event-groups/" + permitted.id;
    expect(
      (await office.call(groupRoute + "/archive", "PATCH", { archived: true }))
        .status,
    ).toBe(409);
    expect(
      (
        await office.call(groupRoute, "PATCH", {
          name: "Verwendete Gruppe",
          campusId: otherCampus.id,
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await office.call("/api/venues/" + venue.id, "PATCH", {
          name: "Verwendeter Ort",
          campusId: otherCampus.id,
          room: "Saal",
        })
      ).status,
    ).toBe(409);
    expect(
      await planner.json(route, "PATCH", {
        ...schedule,
        title: "Command-Event umbenannt",
      }),
    ).toMatchObject({
      appointment: { title: "Command-Event umbenannt", scheduleVersion: 0 },
    });
    expect(await planner.json(route + "/archive", "PATCH")).toEqual({
      ok: true,
    });
    expect((await planner.call(route)).status).toBe(404);
    expect((await planner.call(route, "PATCH", schedule)).status).toBe(404);
    const archived = await env.db.event.findUniqueOrThrow({
      where: { id: event.id },
      include: { appointment: true },
    });
    expect(archived.archivedAt).toBeInstanceOf(Date);
    expect(archived.appointment.archivedAt).toEqual(archived.archivedAt);

    expect(
      await office.json(groupRoute + "/archive", "PATCH", { archived: true }),
    ).toMatchObject({
      id: permitted.id,
      archivedAt: expect.any(String) as unknown,
    });
    expect(
      (await planner.call("/api/venues?eventGroupId=" + permitted.id)).status,
    ).toBe(404);
    expect(
      await office.json(groupRoute + "/archive", "PATCH", { archived: false }),
    ).toMatchObject({
      id: permitted.id,
      archivedAt: null,
    });
    expect(await planner.json("/api/event-groups")).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: permitted.id })]),
    );

    const standalone = await planner.add("/api/appointments", schedule);
    const appointmentRoute = "/api/appointments/" + standalone.id;
    const otherSchedule = { ...schedule, venueId: otherVenue.id };
    const outsideAppointment = await office.add(
      "/api/appointments",
      otherSchedule,
    );
    expect(
      await planner.json("/api/appointments?" + period.toString()),
    ).toEqual([expect.objectContaining({ id: standalone.id })]);
    expect(
      await planner.json(
        "/api/appointments?" +
          period.toString() +
          "&eventGroupId=" +
          permitted.id,
      ),
    ).toEqual([]);
    expect(
      (await planner.call("/api/appointments", "POST", otherSchedule)).status,
    ).toBe(403);
    expect(
      (await planner.call(appointmentRoute, "PATCH", otherSchedule)).status,
    ).toBe(403);
    expect(
      (
        await planner.call(
          "/api/appointments/" + outsideAppointment.id,
          "PATCH",
          schedule,
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await planner.call(
          "/api/appointments/" + outside.appointment.id + "/archive",
          "PATCH",
        )
      ).status,
    ).toBe(404);
    expect(
      await planner.json(appointmentRoute, "PATCH", {
        ...schedule,
        title: "Einzeltermin umbenannt",
      }),
    ).toMatchObject({
      title: "Einzeltermin umbenannt",
      canEdit: true,
    });
    expect(await planner.json(appointmentRoute + "/archive", "PATCH")).toEqual({
      ok: true,
    });
    expect(
      (await planner.call(appointmentRoute, "PATCH", schedule)).status,
    ).toBe(404);
  });

  it("materialisiert und teilt geschützte Serientermine über REST", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Serienstandort",
    });
    const a = await office.add("/api/event-groups", {
      name: "Sonntagsserie",
      campusId: campus.id,
    });
    const b = await office.add("/api/event-groups", {
      name: "Fremde Seriengruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Seriensaal",
      room: "Saal",
      campusId: campus.id,
    });
    const archived = await env.db.venue.create({
      data: {
        name: "Archivierter Serienort",
        campusId: campus.id,
        archivedAt: new Date(),
      },
    });
    const scope = await group("Serienplanungstest", "USER");
    const planner = await person("Serienplanungstest");
    await member(scope.id, planner.id, requireFixture(scope.roles[0]).id);
    await invite(planner.id, "serienplanungstest@example.test");
    const browser = await login("serienplanungstest@example.test");
    const startDate = new Date(Date.now() + 86400000 * 7)
      .toISOString()
      .slice(0, 10);
    const rule = {
      frequency: "weekly",
      interval: 1,
      weekdays: [7],
      count: 4,
      localTime: "10:00",
      durationMinutes: 60,
      startDate,
    };
    const input = {
      title: "Seriengottesdienst",
      venueId: venue.id,
      eventGroupId: a.id,
      rule,
    };
    const route = "/api/calendar/series";
    expect((await browser.call(route, "POST", input)).status).toBe(403);
    await grant(scope.id, "calendar.edit", "EVENT_GROUP", b.id);
    expect((await browser.call(route, "POST", input)).status).toBe(403);
    expect(
      (await office.call(route, "POST", { ...input, venueId: archived.id }))
        .status,
    ).toBe(404);
    const series = await office.add<{ id: string; eventIds: string[] }>(
      route,
      input,
    );
    expect(series.eventIds).toHaveLength(4);
    const third = await office.json<{
      appointment: {
        startsAt: string;
        endsAt: string;
        revision: number;
        seriesId: string;
      };
    }>("/api/events/" + series.eventIds[2]);
    expect(third.appointment.seriesId).toBe(series.id);
    const schedule = {
      title: input.title,
      venueId: venue.id,
      startsAt: new Date(
        +new Date(third.appointment.startsAt) + 3600000,
      ).toISOString(),
      endsAt: new Date(
        +new Date(third.appointment.endsAt) + 3600000,
      ).toISOString(),
    };
    const updateRoute = route + "/occurrences/" + series.eventIds[2];
    const update = {
      schedule,
      scope: "following",
      expectedRevision: third.appointment.revision,
    };
    expect((await browser.call(updateRoute, "PATCH", update)).status).toBe(403);
    const next = await office.json<{ id: string; eventIds: string[] }>(
      updateRoute,
      "PATCH",
      update,
    );
    expect(next.id).not.toBe(series.id);
    expect(next.eventIds).toEqual(series.eventIds.slice(2));
    expect(
      await office.json("/api/events/" + series.eventIds[2]),
    ).toMatchObject({
      appointment: { startsAt: schedule.startsAt, seriesId: next.id },
    });
    expect((await office.call(updateRoute, "PATCH", update)).status).toBe(409);
  });

  it("allows series edits to retain their archived venue within the authorized campus", async () => {
    const title = "Series at an archived venue";
    const campus = await office.add("/api/admin/directory/campuses", {
      name: title,
    });
    const foreign = await office.add("/api/admin/directory/campuses", {
      name: "Foreign venue campus",
    });
    const groupA = await office.add("/api/event-groups", {
      name: title,
      campusId: campus.id,
    });
    const groupB = await office.add("/api/event-groups", {
      name: "Other group",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: title,
      room: "Saal",
      campusId: campus.id,
    });
    const otherArchived = await env.db.venue.create({
      data: {
        name: "Other archived venue",
        campusId: campus.id,
        archivedAt: new Date(),
      },
    });
    const foreignVenue = await office.add("/api/venues", {
      name: "Foreign venue",
      room: "Saal",
      campusId: foreign.id,
    });
    const start = new Date(Date.now() + 3 * 86400000);
    const input = {
      title,
      eventGroupId: groupA.id,
      venueId: venue.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [start.getUTCDay() || 7],
        startDate: start.toISOString().slice(0, 10),
        localTime: "10:00",
        durationMinutes: 60,
        count: 4,
      },
    };
    const route = "/api/calendar/series";
    const series = await office.add<{ id: string; eventIds: string[] }>(
      route,
      input,
    );
    const [first, second, third] = series.eventIds;
    if (!first || !second || !third)
      throw new Error("Missing series occurrences");
    await env.db.venue.update({
      where: { id: venue.id },
      data: { archivedAt: new Date() },
    });
    expect((await office.call(route, "POST", input)).status).toBe(404);

    const editorGroup = await group("Archived venue editors", "USER");
    const email = "archived-venue-editor@example.test";
    const editor = await person("Archived venue editor", email);
    const [role] = editorGroup.roles;
    if (!role) throw new Error("Missing editor role");
    await member(editorGroup.id, editor.id, role.id);
    await invite(editor.id, email);
    const browser = await login(email);
    const read = async (id: string) =>
      (
        await env.db.event.findUniqueOrThrow({
          where: { id },
          include: { appointment: true },
        })
      ).appointment;
    const command = async (
      id: string,
      scope: "single" | "following" | "all",
      minutes: number,
    ) => {
      const current = await read(id);
      const shift = (date: Date) =>
        new Date(+date + minutes * 60000).toISOString();
      return {
        scope,
        expectedRevision: current.revision,
        schedule: {
          title: "Edited " + scope,
          venueId: current.venueId,
          startsAt: shift(current.startsAt),
          endsAt: shift(current.endsAt),
        },
      };
    };
    const occurrence = (id: string) => route + "/occurrences/" + id;
    const all = await command(first, "all", 0);
    expect((await browser.call(occurrence(first), "PATCH", all)).status).toBe(
      403,
    );
    await grant(editorGroup.id, "calendar.edit", "EVENT_GROUP", groupB.id);
    expect((await browser.call(occurrence(first), "PATCH", all)).status).toBe(
      403,
    );
    await grant(editorGroup.id, "calendar.edit", "EVENT_GROUP", groupA.id);
    for (const venueId of [otherArchived.id, foreignVenue.id])
      expect(
        (
          await browser.call(occurrence(first), "PATCH", {
            ...all,
            schedule: { ...all.schedule, venueId },
          })
        ).status,
      ).toBe(404);
    await browser.json(occurrence(first), "PATCH", all);
    expect(await read(third)).toMatchObject({
      title: "Edited all",
      venueId: venue.id,
    });
    const following = await command(second, "following", 30);
    const preview = await browser.json<{ revision: number }>(
      "/api/events/" + second + "/preview-change",
      "POST",
      { scope: following.scope, schedule: following.schedule },
    );
    expect(preview.revision).toBe(following.expectedRevision);
    await browser.json(occurrence(second), "PATCH", following);
    expect(await read(first)).toMatchObject({
      title: "Edited all",
      venueId: venue.id,
    });
    expect(await read(second)).toMatchObject({
      title: "Edited following",
      venueId: venue.id,
      startsAt: new Date(following.schedule.startsAt),
    });
    const single = await command(third, "single", 30);
    await browser.json(occurrence(third), "PATCH", single);
    expect(await read(third)).toMatchObject({
      title: "Edited single",
      venueId: venue.id,
      detached: true,
      startsAt: new Date(single.schedule.startsAt),
    });
  });

  it("schützt Ressourcen und bestätigt parallele Buchungen höchstens einmal", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Buchungsstandort",
    });
    const other = await office.add("/api/admin/directory/campuses", {
      name: "Fremder Buchungsstandort",
    });
    const approvers = await group("Fuhrparktest", "TEAM", {
      campusId: campus.id,
    });
    const grants = await group("Buchungstest-Rechte", "USER");
    const requester = await person("Buchungstest");
    await member(grants.id, requester.id, requireFixture(grants.roles[0]).id);
    await invite(requester.id, "buchungstest@example.test");
    const browser = await login("buchungstest@example.test");
    const route = "/api/resources";
    const input = {
      name: "Gemeindebus",
      campusId: campus.id,
      kind: "VEHICLE",
      mode: "APPROVAL",
      approvalGroupId: approvers.id,
      venueId: null,
    };
    expect(await browser.json(route)).toEqual([]);
    expect((await browser.call(route, "POST", input)).status).toBe(403);
    const resourceManager = await env.db.bundle.findUniqueOrThrow({
      where: { name: "Ressourcenmanager" },
      include: { revisions: true },
    });
    expect(resourceManager.entries).toEqual(defaultBundles.Ressourcenmanager);
    expect(resourceManager.revisions).toMatchObject([
      { entries: defaultBundles.Ressourcenmanager },
    ]);
    await office.add("/api/access/grants", {
      recipientId: grants.id,
      bundleId: resourceManager.id,
      scope: "CAMPUS",
      scopeId: other.id,
    });
    expect((await browser.call(route, "POST", input)).status).toBe(403);
    const resource = await office.add(route, input);
    expect(await browser.json(route)).toEqual([]);
    expect(
      (await browser.call(route + "/" + resource.id, "PATCH", input)).status,
    ).toBe(403);
    expect(
      (await browser.call(route + "/" + resource.id + "/archive", "PATCH"))
        .status,
    ).toBe(403);

    const time = { startsAt: futureStart, endsAt: futureEnd };
    const bookingInput = { ...time, resourceId: resource.id };
    expect(
      (await browser.call(route + "/availability", "POST", bookingInput))
        .status,
    ).toBe(403);
    expect(
      (await browser.call(route + "/bookings", "POST", bookingInput)).status,
    ).toBe(403);
    await grant(grants.id, "resource.book", "CAMPUS", campus.id);
    expect(
      await browser.json(route + "/availability", "POST", bookingInput),
    ).toEqual({ conflicts: [] });
    const first = await office.add<{ id: string; status: string }>(
      route + "/bookings",
      bookingInput,
    );
    const second = await browser.add<{ id: string; status: string }>(
      route + "/bookings",
      bookingInput,
    );
    expect([first.status, second.status]).toEqual(["REQUESTED", "REQUESTED"]);
    const decisionPath = (id: string) => route + "/bookings/" + id;
    expect(
      (
        await browser.call(decisionPath(first.id), "PATCH", {
          status: "CONFIRMED",
        })
      ).status,
    ).toBe(403);
    const decisions = await Promise.all(
      [first, second].map(({ id }) =>
        office.call(decisionPath(id), "PATCH", { status: "CONFIRMED" }),
      ),
    );
    expect(decisions.map(({ status }) => status).sort()).toEqual([200, 409]);
    const loser = requireFixture(decisions[0]).status === 409 ? first : second;
    const winner = loser === first ? second : first;
    expect(
      await env.db.booking.count({
        where: { resourceId: resource.id, status: "CONFIRMED" },
      }),
    ).toBe(1);
    expect(
      await env.db.booking.findUniqueOrThrow({ where: { id: loser.id } }),
    ).toMatchObject({
      status: "REQUESTED",
      decidedAt: null,
      decidedById: null,
    });
    expect(
      (
        await office.call(decisionPath(loser.id), "PATCH", {
          status: "CONFIRMED",
        })
      ).status,
    ).toBe(409);
    for (let replay = 0; replay < 2; replay++) {
      expect(
        await office.json(decisionPath(loser.id), "PATCH", {
          status: "REJECTED",
          reason: "Fahrzeug eingeplant",
        }),
      ).toMatchObject({ id: loser.id, status: "REJECTED" });
    }
    expect(
      await office.json(decisionPath(winner.id), "PATCH", {
        status: "CONFIRMED",
      }),
    ).toMatchObject({ id: winner.id, status: "CONFIRMED" });
    const audit = await env.db.auditLog.findMany({
      where: {
        model: "Booking",
        recordId: { in: [first.id, second.id] },
        operation: "UPDATE",
      },
      select: { recordId: true, after: true },
    });
    expect(audit).toHaveLength(2);
    expect(
      audit.find(({ recordId }) => recordId === winner.id)?.after,
    ).toMatchObject({ status: "CONFIRMED" });
    expect(
      audit.find(({ recordId }) => recordId === loser.id)?.after,
    ).toMatchObject({ status: "REJECTED" });
    const notifications = await env.db.outboundMail.findMany({
      where: {
        OR: [first, second].map(({ id }) => ({
          key: { startsWith: `booking:${id}:` },
        })),
      },
      select: { key: true },
    });
    expect(notifications.map(({ key }) => key).sort()).toEqual(
      [`booking:${winner.id}:CONFIRMED`, `booking:${loser.id}:REJECTED`].sort(),
    );
    const query = new URLSearchParams({ ...time, resourceId: resource.id });
    expect(await browser.json(route + "/bookings?" + query.toString())).toEqual(
      [],
    );
    expect(
      await office.json(route + "/availability", "POST", bookingInput),
    ).toMatchObject({ conflicts: [time] });
    await mailText(
      env.mailUrl,
      ADMIN,
      "Buchung " +
        (winner === first ? "bestätigt" : "abgelehnt") +
        ": Gemeindebus",
    );
    await mailText(
      env.mailUrl,
      "buchungstest@example.test",
      "Buchung " +
        (winner === second ? "bestätigt" : "abgelehnt") +
        ": Gemeindebus",
    );
  });

  it("bucht einen mit dem Eventort verknüpften Saal und gibt die Belegung beim Archivieren frei", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Automatische Buchungen",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Events mit Saal",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Foyer",
      room: "Saal",
      campusId: campus.id,
    });
    const room = await office.add("/api/resources", {
      name: "Saal",
      campusId: campus.id,
      kind: "ROOM",
      mode: "DIRECT",
      approvalGroupId: null,
      venueId: venue.id,
    });
    const input = {
      title: "Event im Saal",
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const event = await office.add("/api/events", input);
    const bookingQuery = new URLSearchParams({
      eventId: event.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    expect(
      await office.json("/api/resources/bookings?" + bookingQuery.toString()),
    ).toMatchObject([{ resourceId: room.id, status: "CONFIRMED" }]);
    const overlap = await office.add("/api/events", {
      ...input,
      title: "Überlappendes Event",
    });
    expect(
      await office.json(
        "/api/resources/bookings?" +
          new URLSearchParams({
            ...Object.fromEntries(bookingQuery),
            eventId: overlap.id,
          }).toString(),
      ),
    ).toMatchObject([{ resourceId: room.id, status: "REQUESTED" }]);
    await office.json("/api/events/" + event.id + "/archive", "PATCH");
    expect(
      await office.json("/api/resources/bookings?" + bookingQuery.toString()),
    ).toEqual([]);
    expect(
      await office.json("/api/resources/availability", "POST", {
        resourceId: room.id,
        startsAt: futureStart,
        endsAt: futureEnd,
      }),
    ).toEqual({ conflicts: [] });
    const appointment = await office.add("/api/appointments", {
      title: "Einzeltermin im Saal",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    expect(
      await env.db.booking.findFirst({
        where: {
          resourceId: room.id,
          eventId: null,
          startsAt: new Date(futureStart),
        },
      }),
    ).toMatchObject({ status: "CONFIRMED" });
    await office.json(
      "/api/appointments/" + appointment.id + "/archive",
      "PATCH",
    );
    expect(
      await office.json("/api/resources/availability", "POST", {
        resourceId: room.id,
        startsAt: futureStart,
        endsAt: futureEnd,
      }),
    ).toEqual({ conflicts: [] });
  });

  it("erzeugt vier Events mit Dienstbedarf, Veranstaltungstyp und Ressourcen aus einer Vorlage", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Vorlagenstandort",
    });
    const other = await office.add("/api/admin/directory/campuses", {
      name: "Fremder Vorlagenstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Vorlagen-Eventgruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Vorlagensaal",
      room: "Saal",
      campusId: campus.id,
    });
    const type = await office.add("/api/event-types", {
      name: "Gottesdiensttyp",
      entryLabel: "Eintrag",
      eventFields: [],
      entryFields: [],
    });
    const category = await office.add("/api/service-categories", {
      name: "Vorlagendienste",
    });
    const team = await group("Vorlagenteam", "TEAM", { campusId: campus.id });
    const foreignTeam = await group("Fremdes Vorlagenteam", "TEAM", {
      campusId: other.id,
    });
    const service = await office.add("/api/services", {
      name: "Begrüßung Vorlage",
      teamId: team.id,
      categoryId: category.id,
    });
    const foreign = await office.add("/api/services", {
      name: "Fremde Begrüßung",
      teamId: foreignTeam.id,
      categoryId: category.id,
    });
    const resource = await office.add("/api/resources", {
      name: "Tontechnik",
      campusId: campus.id,
      kind: "EQUIPMENT",
      mode: "DIRECT",
      approvalGroupId: null,
      venueId: null,
    });
    const path = "/api/event-groups/" + eventGroup.id + "/templates";
    const input = {
      name: "Sonntagsgottesdienst",
      eventTypeId: type.id,
      venueId: venue.id,
      durationMinutes: 75,
      services: [{ serviceId: service.id, count: 2 }],
      resourceIds: [resource.id],
    };
    expect((await client().call(path)).status).toBe(401);
    expect(
      (
        await office.call(path, "POST", {
          ...input,
          services: [{ serviceId: foreign.id, count: 1 }],
        })
      ).status,
    ).toBe(404);
    const template = await office.add(path, input);
    const startDate = new Date(Date.now() + 86400000 * 7)
      .toISOString()
      .slice(0, 10);
    const body = {
      title: input.name,
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      templateId: template.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [7],
        count: 4,
        localTime: "10:00",
        durationMinutes: 75,
        startDate,
      },
    };
    const series = await office.add<{ id: string; eventIds: string[] }>(
      "/api/calendar/series",
      body,
    );
    expect(series.eventIds).toHaveLength(4);
    for (const id of series.eventIds) {
      const event = await office.json<{
        positions: { state: string; service: { id: string } }[];
      }>("/api/events/" + id);
      expect(
        event.positions.map(({ state, service }) => [state, service.id]),
      ).toEqual([
        ["OPEN", service.id],
        ["OPEN", service.id],
      ]);
      expect(
        await env.db.eventCustomData.findUnique({ where: { eventId: id } }),
      ).toMatchObject({ typeId: type.id });
      expect(
        await env.db.booking.findFirst({
          where: { eventId: id, resourceId: resource.id },
        }),
      ).toMatchObject({ status: "REQUESTED" });
    }
    await office.json(path + "/" + template.id, "PATCH", {
      ...input,
      services: [{ serviceId: service.id, count: 1 }],
    });
    expect(
      await env.db.position.count({
        where: { eventId: { in: series.eventIds } },
      }),
    ).toBe(8);
    await office.json(path + "/" + template.id + "/archive", "PATCH");
    expect(
      (await office.call("/api/calendar/series", "POST", body)).status,
    ).toBe(404);
  });

  it("schützt vertrauliche Abwesenheitsgründe und sortiert Dienstkandidaten nach Verfügbarkeit", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Abwesenheitsstandort",
    });
    const another = await office.add("/api/admin/directory/campuses", {
      name: "Anderer Abwesenheitsstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Abwesenheitsgruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Abwesenheitssaal",
      room: "Saal",
      campusId: campus.id,
    });
    const team = await group("Abwesenheitsteam", "TEAM", {
      campusId: campus.id,
    });
    const category = await office.add("/api/service-categories", {
      name: "Abwesenheitsdienste",
    });
    const service = await office.add("/api/services", {
      name: "Ton Abwesenheiten",
      teamId: team.id,
      categoryId: category.id,
    });
    const anna = await person("AbwesenheitAnna", undefined, {
      campusId: campus.id,
    });
    const bella = await person("AbwesenheitBella", undefined, {
      campusId: campus.id,
    });
    const planner = await person("AbwesenheitLeitung");
    for (const candidate of [anna, bella])
      await member(team.id, candidate.id, requireFixture(team.roles[1]).id);
    const planners = await group("Abwesenheitstest-Rechte", "USER");
    await member(planners.id, planner.id, requireFixture(planners.roles[0]).id);
    await invite(anna.id, "abwesenheitanna@example.test");
    await invite(planner.id, "abwesenheitleitung@example.test");
    const owner = await login("abwesenheitanna@example.test");
    const lead = await login("abwesenheitleitung@example.test");
    const route = "/api/people/" + anna.id + "/absences";
    const range = {
      from: day,
      through: new Date(futureEnd).toISOString().slice(0, 10),
      reason: "Vertraulich",
    };
    expect((await lead.call(route, "POST", range)).status).toBe(403);
    await grant(planners.id, "absence.edit", "CAMPUS", another.id);
    expect((await lead.call(route)).status).toBe(403);
    const absence = await owner.add(route, range);
    expect(await owner.json(route)).toMatchObject([{ reason: "Vertraulich" }]);
    await grant(planners.id, "absence.edit", "GROUP", team.id);
    expect(await lead.json(route)).toMatchObject([{ reason: null }]);
    expect(
      (await lead.call(route + "/" + absence.id, "PATCH", range)).status,
    ).toBe(403);
    await grant(planners.id, "person.read", "GROUP", team.id, 4);
    expect(await lead.json(route)).toMatchObject([{ reason: "Vertraulich" }]);

    await owner.json("/api/my-services/preferences/" + service.id, "PUT", {
      preference: "PREFERRED",
      monthlyLimit: 2,
    });
    const event = await office.add("/api/events", {
      title: "Kandidaten mit Abwesenheit",
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: service.id,
      count: 1,
    });
    const position = await env.db.position.findFirstOrThrow({
      where: { eventId: event.id },
    });
    const candidates = await office.json(
      "/api/positions/" + position.id + "/candidates",
    );
    expect(candidates).toMatchObject([
      { id: bella.id, absent: false, acceptedLastEightWeeks: 0 },
      {
        id: anna.id,
        absent: true,
        preference: "PREFERRED",
        monthlyLimit: 2,
        acceptedLastEightWeeks: 0,
      },
    ]);
    await office.add("/api/positions/" + position.id + "/request", {
      personId: anna.id,
    });
    await lead.json(route + "/" + absence.id, "DELETE");
    expect(await owner.json(route)).toEqual([]);
  });

  it("zeigt Raumkonflikte und verschickt je betroffener Person eine Änderungsmail mit neuer Bestätigung", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Verlegungsstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Verlegungsgruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Alter Saal",
      campusId: campus.id,
      room: "Saal",
    });
    const house = await office.add("/api/venues", {
      name: "Neues Gemeindehaus",
      campusId: campus.id,
      room: "Haus",
    });
    const room = await office.add("/api/resources", {
      name: "Neuer Hausraum",
      campusId: campus.id,
      kind: "ROOM",
      mode: "DIRECT",
      approvalGroupId: null,
      venueId: house.id,
    });
    const team = await group("Verlegungsteam", "TEAM", { campusId: campus.id });
    const category = await office.add("/api/service-categories", {
      name: "Verlegungsdienste",
    });
    const service = await office.add("/api/services", {
      name: "Verlegung Ton",
      teamId: team.id,
      categoryId: category.id,
    });
    const volunteer = await person("VerlegungPerson");
    await member(team.id, volunteer.id, requireFixture(team.roles[1]).id);
    const old = {
      title: "Verlegtes Event",
      startsAt: futureStart,
      endsAt: futureEnd,
      venueId: venue.id,
    };
    const event = await office.add("/api/events", {
      ...old,
      eventGroupId: eventGroup.id,
    });
    const input = {
      ...old,
      venueId: house.id,
      startsAt: new Date(+new Date(futureStart) + 3600000).toISOString(),
      endsAt: new Date(+new Date(futureEnd) + 3600000).toISOString(),
    };
    await office.add("/api/resources/bookings", {
      resourceId: room.id,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: service.id,
      count: 1,
    });
    const position = await env.db.position.findFirstOrThrow({
      where: { eventId: event.id },
    });
    await office.add("/api/positions/" + position.id + "/request", {
      personId: volunteer.id,
    });
    const token = tokenFrom(
      await mailText(
        env.mailUrl,
        "verlegungperson@example.test",
        "Dienstanfrage: Verlegung Ton",
      ),
    );
    await client().json("/api/service-link/answer", "POST", {
      token,
      answer: "ACCEPTED",
    });
    await office.json("/api/events/" + event.id + "/agenda", "PATCH", {
      revision: 0,
      items: [
        {
          id: randomUUID(),
          title: "Einlass",
          duration: 5,
          notes: "",
          tasks: [{ title: "Einlass", personId: volunteer.id }],
          song: null,
        },
      ],
    });

    const previewPath = "/api/events/" + event.id + "/preview-change";
    const changePath = "/api/events/" + event.id + "/change";
    expect(
      (await client().call(previewPath, "POST", { schedule: input })).status,
    ).toBe(401);
    const preview = await office.json<{ revision: number }>(
      previewPath,
      "POST",
      { schedule: input },
    );
    expect(preview).toMatchObject({
      revision: 0,
      bookings: expect.arrayContaining([
        expect.objectContaining({ resourceId: room.id, conflict: true }),
      ]) as unknown,
      assignments: expect.arrayContaining([
        expect.objectContaining({ state: "ACCEPTED" }),
      ]) as unknown,
      tasks: expect.arrayContaining([
        expect.objectContaining({ title: "Einlass" }),
      ]) as unknown,
    });
    const change = {
      schedule: input,
      expectedRevision: preview.revision,
      reconfirm: true,
    };
    expect(await office.json(changePath, "PATCH", change)).toMatchObject({
      appointment: { venueId: house.id, revision: 1 },
    });
    expect((await office.call(changePath, "PATCH", change)).status).toBe(409);
    expect(
      await env.db.booking.findFirst({
        where: { eventId: event.id, resourceId: room.id },
      }),
    ).toMatchObject({ status: "REQUESTED" });
    expect(
      await env.db.position.findUnique({ where: { id: position.id } }),
    ).toMatchObject({ state: "RECONFIRM_PENDING" });
    const freshToken = tokenFrom(
      await mailText(
        env.mailUrl,
        "verlegungperson@example.test",
        "Termin geändert: Verlegtes Event",
      ),
    );
    expect(freshToken).not.toBe(token);
    expect(
      await matchingMail(
        env.mailUrl,
        "verlegungperson@example.test",
        "Termin geändert: Verlegtes Event",
      ),
    ).toHaveLength(1);
    await client().json("/api/service-link/answer", "POST", {
      token: freshToken,
      answer: "DECLINED",
    });
    expect(
      await env.db.position.findUnique({ where: { id: position.id } }),
    ).toMatchObject({ state: "OPEN" });
  });

  it("tauscht einen Dienst mit Teamprüfung, einmaligem Antwortlink und Leitungsfreigabe", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Tauschstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Diensttauschgruppe",
      campusId: campus.id,
      swapNeedsApproval: true,
    });
    const venue = await office.add("/api/venues", {
      name: "Tauschsaal",
      campusId: campus.id,
      room: "Saal",
    });
    const team = await group("Tauschteam", "TEAM", { campusId: campus.id });
    const grants = await group("Tauschrechte", "USER");
    const category = await office.add("/api/service-categories", {
      name: "Tauschdienste",
    });
    const service = await office.add("/api/services", {
      name: "Tauschbegrüßung",
      teamId: team.id,
      categoryId: category.id,
    });
    const original = await person("TauschOriginal");
    const replacement = await person("TauschErsatz");
    const outsider = await person("TauschFremd");
    for (const candidate of [original, replacement])
      await member(team.id, candidate.id, requireFixture(team.roles[1]).id);
    await member(grants.id, original.id, requireFixture(grants.roles[0]).id);
    await invite(original.id, "tauschoriginal@example.test");
    const browser = await login("tauschoriginal@example.test");
    const event = await office.add("/api/events", {
      title: "Diensttauschtermin",
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: service.id,
      count: 1,
    });
    const position = await env.db.position.findFirstOrThrow({
      where: { eventId: event.id },
    });
    await office.add("/api/positions/" + position.id + "/request", {
      personId: original.id,
    });
    await client().json("/api/service-link/answer", "POST", {
      token: tokenFrom(
        await mailText(
          env.mailUrl,
          "tauschoriginal@example.test",
          "Dienstanfrage: Tauschbegrüßung",
        ),
      ),
      answer: "ACCEPTED",
    });
    const path = "/api/positions/" + position.id + "/swaps";
    expect(
      (await browser.call(path, "POST", { personId: replacement.id })).status,
    ).toBe(403);
    await grant(grants.id, "service.swap", "EVENT_GROUP", eventGroup.id);
    expect(
      (await browser.call(path, "POST", { personId: outsider.id })).status,
    ).toBe(403);
    const swap = await browser.add<{ id: string; status: string }>(path, {
      personId: replacement.id,
    });
    expect(swap.status).toBe("OFFERED");
    expect(await office.json("/api/events/" + event.id)).toMatchObject({
      positions: [
        {
          state: "SWAP_PENDING",
          attempts: [{ person: { id: original.id }, state: "ACCEPTED" }],
        },
      ],
    });
    const token = tokenFrom(
      await mailText(
        env.mailUrl,
        "tauschersatz@example.test",
        "Diensttausch: Tauschbegrüßung",
      ),
    );
    const responsePath = "/api/service-swap-link/respond";
    const payload = { token, answer: "ACCEPTED" };
    expect(await client().json(responsePath, "POST", payload)).toMatchObject({
      status: "AWAITING_APPROVAL",
    });
    expect(await client().json(responsePath, "POST", payload)).toMatchObject({
      status: "AWAITING_APPROVAL",
    });
    const approval = "/api/service-swaps/" + swap.id + "/approve";
    expect(
      (await browser.call(approval, "POST", { approve: true })).status,
    ).toBe(403);
    expect(
      await office.json(approval, "POST", { approve: true }),
    ).toMatchObject({ status: "ACCEPTED" });
    expect(
      await office.json(approval, "POST", { approve: true }),
    ).toMatchObject({ status: "ACCEPTED" });
    expect(await office.json("/api/events/" + event.id)).toMatchObject({
      positions: [
        {
          state: "ACCEPTED",
          attempts: [
            { person: { id: original.id }, state: "ACCEPTED" },
            { person: { id: replacement.id }, state: "ACCEPTED" },
          ],
        },
      ],
    });
    for (const address of [
      "tauschoriginal@example.test",
      "tauschersatz@example.test",
    ]) {
      await mailText(
        env.mailUrl,
        address,
        "Diensttausch bestätigt: Tauschbegrüßung",
      );
      expect(
        await matchingMail(
          env.mailUrl,
          address,
          "Diensttausch bestätigt: Tauschbegrüßung",
        ),
      ).toHaveLength(1);
    }
  });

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

  it("liefert widerrufbare Kalenderfeeds mit stabiler UID und neuer SEQUENCE", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Kalenderabostandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Abo-Eventgruppe",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Abo-Raum",
      campusId: campus.id,
      room: "Saal",
    });
    const schedule = {
      title: "Abo, Prüfung; Umlaut ä",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const event = await office.add("/api/events", {
      ...schedule,
      eventGroupId: eventGroup.id,
    });
    expect(
      (
        await client().call("/api/calendar/feeds", "POST", {
          eventGroupId: eventGroup.id,
        })
      ).status,
    ).toBe(401);
    const issued = await office.add<{ id: string; url: string }>(
      "/api/calendar/feeds",
      { eventGroupId: eventGroup.id },
    );
    const url = new URL(issued.url);
    expect(url.search).toBe("");
    expect(url.pathname).toMatch(/^\/api\/calendar\/feeds\/[\w-]{43}\.ics$/);
    const first = await client().call(url.pathname);
    expect(first.headers.get("content-type")).toMatch(/text\/calendar/);
    const before = await first.text();
    expect(before).toContain("SUMMARY:Abo\\, Prüfung\\; Umlaut ä");
    expect(before).toContain("SEQUENCE:0");
    expect(
      await (
        await office.call("/api/events/" + event.id + "/calendar.ics")
      ).text(),
    ).toContain(requireFixture(before.match(/UID:[^\r]+/))[0]);
    await office.json("/api/events/" + event.id, "PATCH", {
      ...schedule,
      title: "Abo verschoben",
      startsAt: new Date(+new Date(futureStart) + 3600000).toISOString(),
      endsAt: new Date(+new Date(futureEnd) + 3600000).toISOString(),
    });
    const after = await (await client().call(url.pathname)).text();
    expect(after).toContain(requireFixture(before.match(/UID:[^\r]+/))[0]);
    expect(after).toContain("SEQUENCE:1");
    expect(after).toContain("SUMMARY:Abo verschoben");
    await office.json("/api/calendar/feeds/" + issued.id, "DELETE");
    expect((await client().call(url.pathname)).status).toBe(404);
  });

  it("schützt neue REST-Aktionen ohne Recht und im fremden Geltungsbereich", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "REST eigener Standort",
    });
    const other = await office.add("/api/admin/directory/campuses", {
      name: "REST fremder Standort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "REST geschützte Gruppe",
      campusId: campus.id,
    });
    const otherGroup = await office.add("/api/event-groups", {
      name: "REST fremde Gruppe",
      campusId: other.id,
    });
    const venue = await office.add("/api/venues", {
      name: "REST Saal",
      campusId: campus.id,
      room: "Saal",
    });
    const team = await group("REST geschütztes Team", "TEAM", {
      campusId: campus.id,
    });
    const rights = await group("REST Rechte", "USER");
    const user = await person("RESTFremd");
    const affected = await person("RESTBetroffen", undefined, {
      campusId: campus.id,
    });
    await member(rights.id, user.id, requireFixture(rights.roles[0]).id);
    await invite(user.id, "restfremd@example.test");
    const subject = await login("restfremd@example.test");
    const schedule = {
      title: "REST Termin",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const event = await office.add("/api/events", {
      ...schedule,
      eventGroupId: eventGroup.id,
    });
    const type = await office.add("/api/event-types", {
      name: "REST Typ",
      entriesEnabled: false,
      eventFields: [],
      entryFields: [],
    });
    const templateInput = {
      name: "REST Vorlage",
      eventTypeId: type.id,
      venueId: venue.id,
      durationMinutes: 60,
      services: [],
      resourceIds: [],
    };
    const tp = `/api/event-groups/${eventGroup.id}/templates`;
    const template = await office.add(tp, templateInput);
    const resourceInput = {
      name: "REST Bus",
      campusId: campus.id,
      mode: "APPROVAL",
      kind: "VEHICLE",
      approvalGroupId: team.id,
      venueId: null,
    };
    const resource = await office.add("/api/resources", resourceInput);
    const period = {
      resourceId: resource.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const booking = await office.add("/api/resources/bookings", period);
    const seriesInput = {
      title: "REST Serie",
      venueId: venue.id,
      eventGroupId: eventGroup.id,
      rule: {
        frequency: "weekly",
        interval: 1,
        weekdays: [7],
        count: 1,
        localTime: "10:00",
        durationMinutes: 60,
        startDate: day,
      },
    };
    const created = await office.add<{ id: string; eventIds: string[] }>(
      "/api/calendar/series",
      seriesInput,
    );
    const range = { from: day, through: day };
    const ap = `/api/people/${affected.id}/absences`;
    const absence = await office.add(ap, range);
    const feed = await office.add("/api/calendar/feeds", {
      eventGroupId: eventGroup.id,
    });
    const category = await office.add("/api/service-categories", {
      name: "REST Kategorie",
    });
    const service = await office.add("/api/services", {
      name: "REST Dienst",
      teamId: team.id,
      categoryId: category.id,
    });
    const position = await env.db.position.create({
      data: {
        eventId: event.id,
        serviceId: service.id,
        number: 1,
        state: "SWAP_PENDING",
      },
    });
    const attempt = await env.db.assignmentAttempt.create({
      data: {
        positionId: position.id,
        personId: affected.id,
        state: "ACCEPTED",
        digest: randomUUID(),
        expiresAt: futureStart,
        reminderAt: futureStart,
      },
    });
    const swap = await env.db.swapRequest.create({
      data: {
        positionId: position.id,
        sourceAttemptId: attempt.id,
        offeredById: affected.id,
        needsApproval: true,
        expiresAt: futureStart,
      },
    });
    const song = await env.db.song.create({
      data: {
        title: "REST Lied",
        fileName: "REST Lied.sng",
        digest: randomUUID(),
        author: "",
        melody: "",
        lyrics: "",
        content: new Uint8Array(),
      },
    });
    const arInput = {
      name: "REST Arrangement",
      defaultKey: "C",
      songBeamerVariant: null,
    };
    const arrangement = await env.db.songArrangement.create({
      data: { ...arInput, songId: song.id },
    });
    const sp = `/api/songs/${song.id}/arrangements`;
    const asset = `${sp}/${arrangement.id}`;
    const score = new FormData();
    score.set(
      "file",
      new Blob([new Uint8Array(pdfFixture("REST Noten"))]),
      "Noten.pdf",
    );
    const ep = `/api/events/${event.id}`;
    const blocked: readonly [string, string, unknown?][] = [
      ["POST", "/api/calendar/series", seriesInput],
      [
        "PATCH",
        `/api/calendar/series/occurrences/${created.eventIds[0]}`,
        { scope: "single", schedule, expectedRevision: 0 },
      ],
      ["GET", tp],
      ["GET", `${tp}/options`],
      ["POST", tp, templateInput],
      ["PATCH", `${tp}/${template.id}`, templateInput],
      ["PATCH", `${tp}/${template.id}/archive`],
      ["GET", ap],
      ["POST", ap, range],
      ["PATCH", `${ap}/${absence.id}`, range],
      ["DELETE", `${ap}/${absence.id}`],
      [
        "PUT",
        `/api/my-services/preferences/${service.id}`,
        { preference: "PREFERRED", monthlyLimit: 1 },
      ],
      ["GET", `/api/positions/${position.id}/swap-candidates`],
      ["POST", `/api/positions/${position.id}/swaps`, { personId: null }],
      ["GET", `${ep}/swaps`],
      ["POST", `/api/service-swaps/${swap.id}/respond`, { answer: "ACCEPTED" }],
      ["POST", `/api/service-swaps/${swap.id}/approve`, { approve: true }],
      ["POST", "/api/resources", resourceInput],
      ["PATCH", `/api/resources/${resource.id}`, resourceInput],
      ["PATCH", `/api/resources/${resource.id}/archive`],
      ["POST", "/api/resources/availability", period],
      ["POST", "/api/resources/bookings", period],
      [
        "PATCH",
        `/api/resources/bookings/${booking.id}`,
        { status: "CONFIRMED" },
      ],
      ["POST", `${ep}/preview-change`, { schedule }],
      ["PATCH", `${ep}/change`, { schedule, expectedRevision: 0 }],
      ["GET", sp],
      ["POST", sp, arInput],
      ["PATCH", asset, arInput],
      ["PATCH", `${asset}/archive`],
      ["GET", `${asset}/score`],
      ["PUT", `${asset}/score`, score],
      ["GET", `${ep}/agenda/songs/${song.id}/arrangements`],
      ["GET", `${ep}/agenda/arrangements/${arrangement.id}/score`],
      ["GET", `${ep}/agenda/songbeamer.col`],
      ["POST", "/api/calendar/feeds", { eventGroupId: eventGroup.id }],
      ["GET", `${ep}/calendar.ics`],
    ];
    async function check() {
      for (const [method, path, body] of blocked)
        expect(
          (await subject.call(path, method, body)).status,
          method + " " + path,
        ).toBe(403);
      for (const path of [
        "/api/resources?campusId=" + campus.id,
        "/api/resources/bookings?" + new URLSearchParams(period).toString(),
        "/api/my-services/swaps",
        "/api/my-services/preferences",
        "/api/calendar/feeds",
      ])
        expect(await subject.json(path)).toEqual([]);
      const options = await subject.json<{ campuses: { id: string }[] }>(
        "/api/resources/options",
      );
      expect(options.campuses).not.toContainEqual(
        expect.objectContaining({ id: campus.id }),
      );
      expect(
        (await subject.call(`/api/calendar/feeds/${feed.id}`, "DELETE")).status,
      ).toBe(404);
    }
    await check();
    for (const right of [
      "calendar.read",
      "calendar.edit",
      "event.edit",
      "song.read",
      "song.assign",
      "agenda.read",
      "service.assign",
      "service.swap",
    ])
      await grant(rights.id, right, "EVENT_GROUP", otherGroup.id);
    for (const right of [
      "eventGroup.manage",
      "resource.read",
      "resource.manage",
      "resource.book",
      "resource.approve",
      "absence.edit",
    ])
      await grant(rights.id, right, "CAMPUS", other.id);
    await check();
    const bogus = "a".repeat(43);
    expect(
      (await client().call("/api/calendar/feeds/" + bogus + ".ics")).status,
    ).toBe(404);
    expect(
      (
        await client().call("/api/service-swap-link/preview", "POST", {
          token: bogus,
        })
      ).status,
    ).toBe(410);
    expect(
      (
        await client().call("/api/service-swap-link/respond", "POST", {
          token: bogus,
          answer: "ACCEPTED",
        })
      ).status,
    ).toBe(410);
  });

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
      error: { message: "Forbidden", statusCode: 403, status: 403 },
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

  it("veröffentlicht einzelne Dateien und stabile Serienlinks für dieselbe aktuelle Ausgabe", async () => {
    const guest = client();
    const series = await office.add<{ id: string; slug: string }>(
      "/api/document-series",
      {
        name: "Kircheninformation",
        slug: "kircheninformation",
      },
    );
    const latest = `/api/public/document-series/${series.slug}/latest`;
    const publicLink = (id: string) => `/api/public/documents/${id}`;
    const publish = (id: string, published = true) =>
      office.json(`/api/documents/${id}/publication`, "PATCH", { published });
    const october = { pdf: pdfFixture("Oktober"), cover: coverFixture(192) };
    const november = { pdf: pdfFixture("November"), cover: coverFixture(512) };
    const december = { pdf: pdfFixture("Dezember"), cover: coverFixture(192) };

    function upload(
      title: string,
      month: string,
      files: { pdf: Buffer<ArrayBuffer>; cover?: Buffer<ArrayBuffer> },
      seriesId?: string,
    ) {
      const form = new FormData();
      form.set("title", title);
      form.set("issueDate", `2026-${month}-01`);
      if (seriesId) form.set("seriesId", seriesId);
      form.set(
        "pdf",
        new Blob([files.pdf], { type: "application/pdf" }),
        "heft.pdf",
      );
      if (files.cover)
        form.set(
          "cover",
          new Blob([files.cover], { type: "image/png" }),
          "titel.png",
        );
      return form;
    }
    async function checkFile(
      path: string,
      expected: Buffer,
      mediaType: string,
    ) {
      const response = await guest.call(path);
      expect(response.status, path).toBe(200);
      expect(response.headers.get("content-type")).toBe(mediaType);
      expect(response.headers.get("content-disposition")).toContain(
        mediaType === "application/pdf" ? "attachment" : "inline",
      );
      expect(response.headers.get("cache-control")).toMatch(
        /^public, max-age=/,
      );
      const etag = response.headers.get("etag");
      expect(etag).toMatch(/^"[a-f0-9]{64}"$/);
      const cached = await guest.call(path, "GET", undefined, {
        "If-None-Match": requireFixture(etag),
      });
      expect(cached.status).toBe(304);
      expect(await cached.text()).toBe("");
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(Buffer.from(await response.arrayBuffer())).toEqual(expected);
    }

    expect((await guest.call(latest + "/ausgabe.pdf")).status).toBe(404);
    expect(
      (
        await guest.call(
          "/api/documents",
          "POST",
          upload("Oktober", "10", october, series.id),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await office.call(
          "/api/documents",
          "POST",
          upload("Oktober", "10", october, series.id),
          { origin: "https://extern.example" },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await office.call(
          "/api/documents",
          "POST",
          upload("Ohne Titelbild", "10", { pdf: october.pdf }, series.id),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await office.call(
          "/api/documents",
          "POST",
          upload("Falsches Format", "10", { pdf: Buffer.from("Textdatei") }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await office.call(
          "/api/documents",
          "POST",
          upload("Zu großes Titelbild", "10", {
            pdf: october.pdf,
            cover: Buffer.alloc(3 * 1024 * 1024 + 1),
          }),
        )
      ).status,
    ).toBe(413);

    const nov = await office.add<{ id: string; publishedAt: null }>(
      "/api/documents",
      upload("November", "11", november, series.id),
    );
    expect(nov.publishedAt).toBeNull();
    expect((await guest.call(publicLink(nov.id) + "/ausgabe.pdf")).status).toBe(
      404,
    );
    expect((await guest.call(publicLink(nov.id) + "/titelbild")).status).toBe(
      404,
    );
    expect(
      (await guest.call(`/api/documents/${nov.id}/files/ausgabe.pdf`)).status,
    ).toBe(401);
    expect(
      (await office.call(`/api/documents/${nov.id}/files/ausgabe.pdf`)).status,
    ).toBe(200);
    await publish(nov.id);

    const oct = await office.add(
      "/api/documents",
      upload("Oktober", "10", october, series.id),
    );
    await publish(oct.id);
    const dec = await office.add(
      "/api/documents",
      upload("Dezember", "12", december, series.id),
    );
    await checkFile(latest + "/ausgabe.pdf", november.pdf, "application/pdf");
    await checkFile(latest + "/titelbild", november.cover, "image/png");
    await checkFile(
      publicLink(oct.id) + "/ausgabe.pdf",
      october.pdf,
      "application/pdf",
    );

    await publish(dec.id);
    await checkFile(latest + "/ausgabe.pdf", december.pdf, "application/pdf");
    await checkFile(latest + "/titelbild", december.cover, "image/png");
    expect(
      (
        await office.call(
          `/api/documents/${dec.id}`,
          "PATCH",
          upload("Überarbeitet", "12", december),
        )
      ).status,
    ).toBe(409);
    await publish(dec.id, false);
    await checkFile(latest + "/ausgabe.pdf", november.pdf, "application/pdf");
    await checkFile(latest + "/titelbild", november.cover, "image/png");
    expect((await guest.call(publicLink(dec.id) + "/ausgabe.pdf")).status).toBe(
      404,
    );

    const revised = pdfFixture("Dezember korrigiert");
    const draftRoute = `/api/documents/${dec.id}`;
    const invalidUpdate = await office.call(
      draftRoute,
      "PATCH",
      upload("Ungültige Überarbeitung", "12", {
        pdf: revised,
        cover: Buffer.from("Kein Titelbild"),
      }),
    );
    expect(invalidUpdate.status).toBe(400);
    const afterInvalidUpdate = await office.call(
      draftRoute + "/files/ausgabe.pdf",
    );
    expect(Buffer.from(await afterInvalidUpdate.arrayBuffer())).toEqual(
      december.pdf,
    );
    const metadataOnly = new FormData();
    metadataOnly.set("title", "Dezember intern");
    metadataOnly.set("issueDate", "2026-12-01");
    expect(await office.json(draftRoute, "PATCH", metadataOnly)).toMatchObject({
      title: "Dezember intern",
      hasCover: true,
    });
    const afterMetadata = await office.call(draftRoute + "/files/ausgabe.pdf");
    expect(Buffer.from(await afterMetadata.arrayBuffer())).toEqual(
      december.pdf,
    );
    await office.json(
      `/api/documents/${dec.id}`,
      "PATCH",
      upload("Dezember korrigiert", "12", { pdf: revised }),
    );
    const published = await publish(dec.id);
    expect(await publish(dec.id)).toEqual(published);
    await checkFile(
      publicLink(dec.id) + "/ausgabe.pdf",
      revised,
      "application/pdf",
    );
    await checkFile(latest + "/titelbild", december.cover, "image/png");
    await office.json(`/api/document-series/${series.id}`, "PATCH", {
      name: "Gemeindebrief",
      slug: "andere-kennung",
    });
    await checkFile(latest + "/ausgabe.pdf", revised, "application/pdf");

    const single = await office.add(
      "/api/documents",
      upload("Aushang", "12", { pdf: december.pdf }),
    );
    await publish(single.id);
    await checkFile(
      publicLink(single.id) + "/ausgabe.pdf",
      december.pdf,
      "application/pdf",
    );
    expect(
      (await guest.call(publicLink(single.id) + "/titelbild")).status,
    ).toBe(404);
    const binaryAudit = await env.db.auditLog.findMany({
      where: { model: "DocumentFile" },
    });
    expect(binaryAudit.length).toBeGreaterThan(5);
    for (const entry of binaryAudit)
      expect(entry.after).not.toHaveProperty("content");

    const editorPerson = await person("Redaktion");
    const editors = await group("Redaktion", "USER");
    await member(
      editors.id,
      editorPerson.id,
      requireFixture(editors.roles[0]).id,
    );
    await invite(editorPerson.id, "redaktion@example.test");
    const editor = await login("redaktion@example.test");
    expect((await editor.call("/api/document-series")).status).toBe(403);
    await grant(editors.id, "document.manage");
    expect((await editor.call("/api/document-series")).status).toBe(200);
  });

  it("liefert Health, Swagger und einheitliche Fehler. Geschützte Routen verlangen eine Session", async () => {
    expect(await client().json("/health")).toEqual({ status: "ok" });
    const health = await client().call("/health");
    expect(health.headers.has("x-powered-by")).toBe(false);
    expect(health.headers.get("x-content-type-options")).toBe("nosniff");
    expect(health.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
    const malformedSession = await client().call(
      "/API/AUTH/ME",
      "GET",
      undefined,
      {
        cookie:
          "gemeinde_session=" + encodeURIComponent('j:{"shape":"object"}'),
        accept: "text/html",
      },
    );
    expect(malformedSession.status).toBe(401);
    const logout = await client().call("/api/auth/logout", "POST", undefined, {
      cookie: "gemeinde_session=abgelaufen",
    });
    expect(logout.status).toBe(201);
    expect(logout.headers.get("set-cookie")).toContain("gemeinde_session=;");
    expect(malformedSession.headers.get("cache-control")).toBe("no-store");
    const auth = client();
    const document = await auth.json<{
      paths: Record<string, Record<string, { summary?: string }>>;
    }>("/api/docs-json");
    expect(Object.keys(document.paths).length).toBeGreaterThan(40);
    const publicRoutes = new Set([
      "/health",
      "/api/auth/login",
      "/api/auth/logout",
      "/api/auth/password-policy",
      "/api/auth/reset-request",
      "/api/auth/reset",
      "/api/auth/accept-invitation",
      "/api/service-link/preview",
      "/api/service-link/answer",
      "/api/service-swap-link/preview",
      "/api/service-swap-link/respond",
      "/api/calendar/feeds/{token}.ics",
      "/api/public/documents/{id}/{file}",
      "/api/public/document-series/{slug}/latest/{file}",
    ]);
    for (const [path, methods] of Object.entries(document.paths)) {
      if (publicRoutes.has(path)) continue;
      for (const [method, operation] of Object.entries(methods)) {
        expect(operation.summary).toBeTruthy();
        const url = path.replace(/\{[^}]+\}/g, randomUUID());
        const response = await auth.call(
          url,
          method.toUpperCase(),
          method === "get" ? undefined : {},
        );
        expect(response.status, method + " " + path).toBe(401);
      }
    }
    const invalid = await office.call("/api/people", "POST", {
      firstName: "",
      lastName: "",
    });
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: {
        status: 400,
        details: [{ path: "firstName" }, { path: "lastName" }],
      },
    });
    const csrf = await office.call(
      "/api/people",
      "POST",
      { firstName: "A", lastName: "B" },
      { origin: "https://unrelated.example.test" },
    );
    expect(csrf.status).toBe(403);
  });

  it("verknüpft Einladungen mit der Person und sichert Anmeldung, 2FA, Wiederherstellung und Reset ab", async () => {
    const email = "auth-user@example.test";
    const user = await person("Anmeldung", email);
    const team = await group("Authteam");
    const second = await group("Zweites Authteam");
    for (const group of [team, second])
      await member(group.id, user.id, requireFixture(group.roles[0]).id);
    const invitationPath = "/api/people/" + user.id + "/invitation";
    const withoutInvitation = await office.call(invitationPath);
    expect(withoutInvitation.status).toBe(200);
    expect(withoutInvitation.headers.get("content-type")).toContain(
      "application/json",
    );
    expect(await withoutInvitation.json()).toBeNull();
    await office.add(invitationPath, {});
    expect(await office.json(invitationPath)).toMatchObject({ state: "OPEN" });
    const obsolete = tokenFrom(
      await mailText(env.mailUrl, email, "Einladung zur Gemeindeplanung"),
    );
    await office.add(invitationPath, {});
    expect(
      (
        await client().call("/api/auth/accept-invitation", "POST", {
          token: obsolete,
          password: PASSWORD,
        })
      ).status,
    ).toBe(400);
    await expect
      .poll(
        async () =>
          (
            await matchingMail(
              env.mailUrl,
              email,
              "Einladung zur Gemeindeplanung",
            )
          ).length,
      )
      .toBe(2);
    const token = tokenFrom(
      await mailText(env.mailUrl, email, "Einladung zur Gemeindeplanung"),
    );
    expect(token).not.toBe(obsolete);
    expect(await client().json("/api/auth/password-policy")).toEqual({
      minLength: PASSWORD_MIN_LENGTH,
    });
    const tooShort = await client().call(
      "/api/auth/accept-invitation",
      "POST",
      {
        token,
        password: PASSWORD.slice(0, PASSWORD_MIN_LENGTH - 1),
      },
    );
    expect(tooShort.status).toBe(400);
    expect(await tooShort.json()).toMatchObject({
      error: {
        message: expect.stringContaining(
          `mindestens ${PASSWORD_MIN_LENGTH} Zeichen`,
        ) as unknown,
      },
    });
    await client().add("/api/auth/accept-invitation", {
      token,
      password: PASSWORD,
    });
    expect(
      (
        await client().call("/api/auth/accept-invitation", "POST", {
          token,
          password: PASSWORD,
        })
      ).status,
    ).toBe(400);
    expect(
      await office.json("/api/people/" + user.id + "/invitation"),
    ).toMatchObject({ state: "ACCEPTED" });
    expect(
      await env.db.membership.count({
        where: { personId: user.id, archivedAt: null },
      }),
    ).toBe(2);

    const browser = client();
    const originalSignIn = await browser.call("/api/auth/login", "POST", {
      email,
      password: PASSWORD,
    });
    expect(originalSignIn.status).toBe(201);
    const [originalCookie] = requireFixture(
      originalSignIn.headers.get("set-cookie"),
    ).split(";", 1);
    assert(originalCookie);
    await browser.add("/api/auth/login", { email, password: PASSWORD });
    expect(
      (
        await client().call("/api/auth/me", "GET", undefined, {
          cookie: originalCookie,
        })
      ).status,
    ).toBe(401);
    const olderSession = await login(email);
    expect(await browser.json("/api/auth/me")).toMatchObject({
      personId: user.id,
      simulation: false,
    });
    const denied = await browser.call("/api/access/grants");
    expect(denied.status).toBe(403);
    expect(
      (
        await browser.call("/api/auth/totp/setup", "POST", {
          password: "Falsches Passwort",
        })
      ).status,
    ).toBe(401);
    const { secret } = await browser.json<{ secret: string }>(
      "/api/auth/totp/setup",
      "POST",
      { password: PASSWORD },
    );
    const otp = new TOTP({ secret: Secret.fromBase32(secret), period: 30 });
    expect(
      (
        await olderSession.call("/api/auth/totp/confirm", "POST", {
          code: otp.generate(),
        })
      ).status,
    ).toBe(400);
    const recovery = await browser.json<{ codes: string[] }>(
      "/api/auth/totp/confirm",
      "POST",
      { code: otp.generate() },
    );
    expect(recovery.codes).toHaveLength(10);
    expect((await olderSession.call("/api/auth/me")).status).toBe(401);
    expect((await browser.call("/api/auth/me")).status).toBe(200);
    expect(
      (
        await client().call("/api/auth/login", "POST", {
          email,
          password: PASSWORD,
        })
      ).status,
    ).toBe(401);
    const currentCode = otp.generate({ timestamp: Date.now() + 30_000 });
    await login(email, PASSWORD, currentCode);
    expect(
      (
        await client().call("/api/auth/login", "POST", {
          email,
          password: PASSWORD,
          code: currentCode,
        })
      ).status,
    ).toBe(401);
    const recovered = await login(email, PASSWORD, recovery.codes[0]);
    expect(
      (
        await client().call("/api/auth/login", "POST", {
          email,
          password: PASSWORD,
          code: recovery.codes[0],
        })
      ).status,
    ).toBe(401);
    expect((await recovered.call("/api/auth/logout", "POST")).status).toBe(201);
    expect((await recovered.call("/api/auth/me")).status).toBe(401);

    await client().add("/api/auth/reset-request", { email });
    const reset = tokenFrom(
      await mailText(env.mailUrl, email, "Passwort zurücksetzen"),
    );
    await client().add("/api/auth/reset-request", { email });
    await expect
      .poll(
        async () =>
          (await matchingMail(env.mailUrl, email, "Passwort zurücksetzen"))
            .length,
      )
      .toBe(2);
    const latestReset = tokenFrom(
      await mailText(env.mailUrl, email, "Passwort zurücksetzen"),
    );
    expect(latestReset).not.toBe(reset);
    const password = "Neues-Testpasswort-27!".slice(0, PASSWORD_MIN_LENGTH);
    const deniedReset = await client().call("/api/auth/reset", "POST", {
      token: reset,
      password: password.slice(1),
    });
    expect(deniedReset.status).toBe(400);
    expect(await deniedReset.json()).toMatchObject({
      error: {
        message: expect.stringContaining(
          `mindestens ${PASSWORD_MIN_LENGTH} Zeichen`,
        ) as unknown,
      },
    });
    const concurrentResets = await Promise.all([
      client().call("/api/auth/reset", "POST", { token: reset, password }),
      client().call("/api/auth/reset", "POST", { token: reset, password }),
    ]);
    expect(concurrentResets.map(({ status }) => status).sort()).toEqual([
      201, 400,
    ]);
    expect(
      (
        await client().call("/api/auth/reset", "POST", {
          token: latestReset,
          password,
        })
      ).status,
    ).toBe(400);
    expect((await browser.call("/api/auth/me")).status).toBe(401);
    expect(
      (
        await client().call("/api/auth/reset", "POST", {
          token: reset,
          password,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await client().call("/api/auth/login", "POST", {
          email,
          password: PASSWORD,
          code: recovery.codes[1],
        })
      ).status,
    ).toBe(401);
    const afterReset = await login(email, password, recovery.codes[1]);
    expect(await afterReset.json("/api/auth/me")).toMatchObject({
      totpEnabled: true,
    });
    const otherAfterReset = await login(email, password, recovery.codes[2]);
    await afterReset.add("/api/auth/totp/disable", {
      password,
      code: recovery.codes[3],
    });
    expect(await afterReset.json("/api/auth/me")).toMatchObject({
      totpEnabled: false,
    });
    expect((await otherAfterReset.call("/api/auth/me")).status).toBe(401);
    expect(
      await env.db.recoveryCode.count({
        where: { personId: user.id, usedAt: null },
      }),
    ).toBe(0);
    await login(email, password);
    const unknown = client();
    for (let attempt = 0; attempt < 13; attempt++) {
      const denied = await unknown.call("/api/auth/login", "POST", {
        email: "unbekannt@example.test",
        password: PASSWORD,
      });
      expect(denied.status).toBe(attempt === 12 ? 429 : 401);
    }
    const expired = "x".repeat(45);
    await env.db.accountToken.create({
      data: {
        personId: user.id,
        email,
        kind: "RESET",
        digest: digest(expired),
        expiresAt: new Date(0),
      },
    });
    expect(
      (
        await client().call("/api/auth/reset", "POST", {
          token: expired,
          password,
        })
      ).status,
    ).toBe(400);
  });

  it("meldet eine gesperrte Zwei-Faktor-Anmeldung wie eine fehlgeschlagene Anmeldung", async () => {
    const email = "faktorsperre@example.test";
    const user = await person("Faktorsperre", email);
    await invite(user.id, email);
    const browser = await login(email);
    const account = await env.db.userAccount.findUniqueOrThrow({
      where: { personId: user.id },
    });
    const { secret } = await browser.json<{ secret: string }>(
      "/api/auth/totp/setup",
      "POST",
      { password: PASSWORD },
    );
    const otp = new TOTP({ secret: Secret.fromBase32(secret), period: 30 });
    const { codes } = await browser.json<{ codes: string[] }>(
      "/api/auth/totp/confirm",
      "POST",
      { code: otp.generate() },
    );
    const windowMs = 15 * 60_000;
    const window = Math.floor(Date.now() / windowMs);
    await env.db.rateBucket.createMany({
      data: [window, window + 1].map((period) => ({
        id: digest(`login-factor:${account.id}:${period}`),
        count: 12,
        expiresAt: new Date((period + 1) * windowMs),
      })),
    });
    const code = requireFixture(codes[0]);
    const wrongPassword = await client().call("/api/auth/login", "POST", {
      email,
      password: "Falsches Passwort",
      code,
    });
    const blockedFactor = await client().call("/api/auth/login", "POST", {
      email,
      password: PASSWORD,
      code,
    });

    expect(wrongPassword.status).toBe(401);
    expect(blockedFactor.status).toBe(wrongPassword.status);
    expect(await blockedFactor.json()).toEqual(await wrongPassword.json());
    expect(blockedFactor.headers.has("set-cookie")).toBe(false);
  });

  it("wendet Feldstufen und Gruppenrechte in Profil, Suche, CSV, Historie und Kommunikation an", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Nord",
    });
    const south = await office.add("/api/admin/directory/campuses", {
      name: "Süd",
    });
    const statuses = await Promise.all(
      ["Gast", "Mitglied", "Kind"].map((name) =>
        office.add("/api/admin/directory/person-statuses", { name }),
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
      "/api/groups/" + team.id + "/members?at=" + day,
    );
    expect(roster.map((row) => row.personId)).not.toContain(
      requireFixture(parents[0]).id,
    );
    expect(await office.json("/api/people?archived=true")).toMatchObject([
      { id: requireFixture(parents[0]).id },
    ]);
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
          validFrom: day,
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
          after: expect.objectContaining({ name: "Kind" }) as unknown,
        }),
      ]),
    );
  });

  it("schützt Benutzergruppen-Identitäten vor delegierter Personenverwaltung", async () => {
    const operator = await person("Buerodelegation");
    const role = await group("Delegierter Personenservice", "USER");
    await member(role.id, operator.id, requireFixture(role.roles[0]).id);
    await grant(role.id, "person.read", "GLOBAL", undefined, 3);
    await grant(role.id, "person.edit", "GLOBAL", undefined, 3);
    await grant(role.id, "person.invite");
    await grant(role.id, "person.archive");
    await grant(role.id, "audit.read");
    await invite(operator.id, "buerodelegation@example.test");
    const delegated = await login("buerodelegation@example.test");
    expect((await delegated.call("/api/admin/audit")).status).toBe(403);

    const subject = await person("Rechtekonto");
    const profile = "/api/people/" + subject.id;
    await delegated.add(profile + "/invitation", {});
    const originalLink = tokenFrom(
      await mailText(
        env.mailUrl,
        "rechtekonto@example.test",
        "Einladung zur Gemeindeplanung",
      ),
    );
    await delegated.json(profile, "PATCH", {
      email: "rechtekonto-neu@example.test",
    });
    await delegated.json(profile, "PATCH", {
      email: "rechtekonto@example.test",
    });
    expect(await delegated.json(profile + "/invitation")).toMatchObject({
      state: "EXPIRED",
    });
    expect(
      (
        await client().call("/api/auth/accept-invitation", "POST", {
          token: originalLink,
          password: PASSWORD,
        })
      ).status,
    ).toBe(400);

    await delegated.add(profile + "/invitation", {});
    await expect
      .poll(
        async () =>
          (
            await matchingMail(
              env.mailUrl,
              "rechtekonto@example.test",
              "Einladung zur Gemeindeplanung",
            )
          ).length,
      )
      .toBe(2);
    const pending = tokenFrom(
      await mailText(
        env.mailUrl,
        "rechtekonto@example.test",
        "Einladung zur Gemeindeplanung",
      ),
    );
    const managedRole = await group("Besondere Zuständigkeit", "USER");
    await member(
      managedRole.id,
      subject.id,
      requireFixture(managedRole.roles[0]).id,
    );
    expect(
      (
        await client().call("/api/auth/accept-invitation", "POST", {
          token: pending,
          password: PASSWORD,
        })
      ).status,
    ).toBe(400);
    expect(await delegated.json(profile)).toMatchObject({
      canInvite: false,
      canArchive: false,
    });
    expect(
      (
        await delegated.call(profile, "PATCH", {
          email: "andere-adresse@example.test",
        })
      ).status,
    ).toBe(403);
    expect(
      (await delegated.call(profile + "/archive", "PATCH", { archived: true }))
        .status,
    ).toBe(403);
    expect((await delegated.call(profile + "/invitation", "POST")).status).toBe(
      403,
    );
    await office.add(profile + "/invitation", {});
    await expect
      .poll(
        async () =>
          (
            await matchingMail(
              env.mailUrl,
              "rechtekonto@example.test",
              "Einladung zur Gemeindeplanung",
            )
          ).length,
      )
      .toBe(3);
    const managed = tokenFrom(
      await mailText(
        env.mailUrl,
        "rechtekonto@example.test",
        "Einladung zur Gemeindeplanung",
      ),
    );
    await member(
      managedRole.id,
      subject.id,
      requireFixture(managedRole.roles[0]).id,
    );
    await client().add("/api/auth/accept-invitation", {
      token: managed,
      password: PASSWORD,
    });
    const memberSession = await login("rechtekonto@example.test");
    expect(
      await office.json(profile + "/archive", "PATCH", { archived: true }),
    ).toEqual({ archived: true });
    expect((await memberSession.call("/api/auth/me")).status).toBe(401);
    expect(
      await office.json(profile + "/archive", "PATCH", { archived: false }),
    ).toEqual({ archived: false });
    expect((await memberSession.call("/api/auth/me")).status).toBe(401);
    const newSession = await login("rechtekonto@example.test");
    expect((await newSession.call("/api/auth/me")).status).toBe(200);
  });

  it("schützt die letzte Rechteverwaltung und verlangt verifizierte Konten für neue Benutzergruppen", async () => {
    const adminGrant = await env.db.grant.findFirstOrThrow({
      where: { permission: "access.manage", scope: "GLOBAL", archivedAt: null },
    });
    expect(
      (
        await office.call(
          "/api/access/grants/" + adminGrant.id + "/archive",
          "PATCH",
        )
      ).status,
    ).toBe(409);

    const team = await group("Befristete Mitgliedschaft", "TEAM");
    const helper = await person("BefristeterHelfer");
    await member(
      team.id,
      helper.id,
      requireFixture(team.roles[0]).id,
      "2024-01-01",
    );
    await office.add("/api/groups/" + team.id + "/members", {
      personId: helper.id,
      roleId: requireFixture(team.roles[0]).id,
      state: "PENDING",
      validFrom: "2024-02-01",
      validTo: "2024-03-01",
    });
    expect(
      await office.json("/api/groups/" + team.id + "/members?at=2024-04-01"),
    ).toMatchObject([
      { personId: helper.id, state: "ACTIVE", validFrom: "2024-03-01" },
    ]);

    await env.db.userAccount.create({
      data: {
        personId: helper.id,
        email: "befristeterhelfer@example.test",
        passwordHash: "fixture",
        verifiedForAccess: false,
      },
    });
    const role = await group("Verifizierte Benutzergruppe", "USER");
    const members = "/api/groups/" + role.id + "/members";
    const membership = {
      personId: helper.id,
      roleId: requireFixture(role.roles[0]).id,
      state: "ACTIVE",
      validFrom: day,
    };
    expect((await office.call(members, "POST", membership)).status).toBe(409);
    await invite(helper.id, "befristeterhelfer@example.test");
    await office.add(members, membership);
  });

  it("verwirft eine überholte Einladung vor einer SMTP-Wiederholung", async () => {
    const recipient = await person("EinladungAdresse");
    const profile = "/api/people/" + recipient.id;
    const refusedBefore = env.smtp.refused;
    env.smtp.blocked = true;
    try {
      await office.add(profile + "/invitation", {});
      await expect
        .poll(() => env.smtp.refused, { timeout: 5000 })
        .toBeGreaterThan(refusedBefore);
      await office.json(profile, "PATCH", {
        email: "einladung-neu@example.test",
      });
    } finally {
      env.smtp.blocked = false;
    }
    const token = await env.db.accountToken.findFirstOrThrow({
      where: { personId: recipient.id, kind: "INVITATION" },
    });
    await expect
      .poll(
        async () =>
          (
            await env.db.outboundMail.findUnique({
              where: { key: "account:" + token.id },
            })
          )?.canceledAt,
        { timeout: 18000 },
      )
      .toBeInstanceOf(Date);
    expect(
      await matchingMail(
        env.mailUrl,
        "einladungadresse@example.test",
        "Einladung zur Gemeindeplanung",
      ),
    ).toHaveLength(0);
  });

  it("wiederholt eine fehlgeschlagene SMTP-Zustellung automatisch", async () => {
    const recipient = await person("Wiederholung");
    env.smtp.blocked = true;
    try {
      await office.add("/api/mail/messages", {
        personIds: [recipient.id],
        subject: "SMTP Retry Test",
        text: "Nach dem Verbindungsabbruch zugestellt",
      });
      await expect
        .poll(() => env.smtp.refused, { timeout: 5000 })
        .toBeGreaterThan(0);
      expect(
        await matchingMail(
          env.mailUrl,
          "wiederholung@example.test",
          "SMTP Retry Test",
        ),
      ).toHaveLength(0);
    } finally {
      env.smtp.blocked = false;
    }
    expect(
      await mailText(
        env.mailUrl,
        "wiederholung@example.test",
        "SMTP Retry Test",
      ),
    ).toBe("Nach dem Verbindungsabbruch zugestellt");
    expect(
      await matchingMail(
        env.mailUrl,
        "wiederholung@example.test",
        "SMTP Retry Test",
      ),
    ).toHaveLength(1);
  });

  it("erinnert genau einmal, benachrichtigt je Person und übernimmt Einsätze bei einer Dublette", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Planungsstandort",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Integration Events",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Saal Test",
      campusId: campus.id,
      room: "1",
    });
    const secondVenue = await office.add("/api/venues", {
      name: "Gemeindehaus Test",
      campusId: campus.id,
      address: "Weg 1",
    });
    const teamName = "Integration Welcome";
    const team = await group(teamName, "TEAM", {
      campusId: campus.id,
    });
    const category = await office.add("/api/service-categories", {
      name: "Welcome Test",
    });
    const service = await office.add("/api/services", {
      name: "Türdienst",
      teamId: team.id,
      categoryId: category.id,
    });
    expect(
      (
        await office.call("/api/service-categories/" + category.id, "PATCH", {
          archived: true,
        })
      ).status,
    ).toBe(409);
    const helper = await person("Helferin");
    await member(team.id, helper.id, requireFixture(team.roles[0]).id);
    const schedule = {
      title: "Integration Sonntag",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const event = await office.add("/api/events", {
      ...schedule,
      eventGroupId: eventGroup.id,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: service.id,
      count: 2,
    });
    await office.json("/api/admin/settings", "PATCH", {
      name: "Gemeinde Integration",
      reminderHours: 12,
    });
    expect(await office.json("/api/directory")).toMatchObject({
      settings: { reminderHours: 12, name: "Gemeinde Integration" },
    });
    const detail = await office.json<{
      positions: { id: string; state: string }[];
    }>("/api/events/" + event.id);
    expect(detail.positions.map((position) => position.state)).toEqual([
      "OPEN",
      "OPEN",
    ]);
    const first = requireFixture(detail.positions[0]).id;
    const sameService = requireFixture(detail.positions[1]).id;
    const race = await Promise.all(
      [1, 2].map(() =>
        office.call("/api/positions/" + first + "/request", "POST", {
          personId: helper.id,
        }),
      ),
    );
    expect(race.map((response) => response.status).sort()).toEqual([201, 409]);
    const link = tokenFrom(
      await mailText(
        env.mailUrl,
        "helferin@example.test",
        "Dienstanfrage: Türdienst",
      ),
    );
    const attempt = await env.db.assignmentAttempt.findFirstOrThrow({
      where: { positionId: first },
    });
    expect(
      Math.abs(+attempt.reminderAt - +attempt.requestedAt - 12 * 3600000),
    ).toBeLessThan(500);
    await env.db.assignmentAttempt.update({
      where: { id: attempt.id },
      data: { reminderAt: new Date(0) },
    });
    await env.db
      .$executeRaw`UPDATE pgboss.job SET start_after = now() WHERE name = 'gemeinde-service-reminder' AND data->>'id' = ${attempt.id} AND data->>'task' = 'remind'`;
    const reminder = await mailText(
      env.mailUrl,
      "helferin@example.test",
      "Erinnerung: Türdienst",
    );
    expect(tokenFrom(reminder)).toBe(link);
    await env.db
      .$executeRaw`UPDATE pgboss.job SET state = 'retry', start_after = now() WHERE name = 'gemeinde-service-reminder' AND data->>'id' = ${attempt.id} AND data->>'task' = 'remind'`;
    await delay(1700);
    expect(
      await matchingMail(
        env.mailUrl,
        "helferin@example.test",
        "Erinnerung: Türdienst",
      ),
    ).toHaveLength(1);
    const answers = await Promise.all(
      [1, 2].map(() =>
        client().call("/api/service-link/answer", "POST", {
          token: link,
          answer: "ACCEPTED",
        }),
      ),
    );
    expect(answers.map(({ status }) => status).sort()).toEqual([201, 410]);
    expect(
      (
        await client().call("/api/service-link/answer", "POST", {
          token: link,
          answer: "DECLINED",
        })
      ).status,
    ).toBe(410);
    expect(
      (
        await office.call(
          "/api/positions/" + sameService + "/request",
          "POST",
          { personId: helper.id },
        )
      ).status,
    ).toBe(404);
    const demand = "/api/events/" + event.id + "/demand";
    expect(
      (await office.call(demand, "PATCH", { serviceId: service.id, count: 0 }))
        .status,
    ).toBe(409);
    await office.json(demand, "PATCH", { serviceId: service.id, count: 1 });
    expect(
      await env.db.position.findUnique({ where: { id: sameService } }),
    ).toMatchObject({
      archivedAt: expect.any(Date) as unknown,
    });
    await office.json(demand, "PATCH", { serviceId: service.id, count: 2 });
    expect(
      await env.db.position.findUnique({ where: { id: sameService } }),
    ).toMatchObject({
      archivedAt: null,
      state: "OPEN",
    });
    const extraService = await office.add("/api/services", {
      name: "Gästebetreuung",
      teamId: team.id,
      categoryId: category.id,
    });
    await office.json("/api/events/" + event.id + "/demand", "PATCH", {
      serviceId: extraService.id,
      count: 1,
    });
    const second = (
      await env.db.position.findFirstOrThrow({
        where: { eventId: event.id, serviceId: extraService.id },
      })
    ).id;
    expect(
      await office.json("/api/positions/" + second + "/candidates"),
    ).toContainEqual(
      expect.objectContaining({ id: helper.id, hasOverlap: true }),
    );
    await office.add("/api/positions/" + second + "/request", {
      personId: helper.id,
    });
    const pendingBeforeMove = await env.db.assignmentAttempt.findFirstOrThrow({
      where: { positionId: second, state: "REQUESTED" },
    });
    expect(pendingBeforeMove.expiresAt.toISOString()).toBe(futureStart);
    await env.db.assignmentAttempt.update({
      where: { id: pendingBeforeMove.id },
      data: { reminderAt: pendingBeforeMove.expiresAt },
    });
    const moved = {
      ...schedule,
      startsAt: new Date(+new Date(futureStart) + 3600000).toISOString(),
      endsAt: new Date(+new Date(futureEnd) + 3600000).toISOString(),
      venueId: secondVenue.id,
    };
    await office.json("/api/events/" + event.id, "PATCH", moved);
    await office.json("/api/events/" + event.id, "PATCH", moved);
    expect(
      await env.db.assignmentAttempt.findUnique({
        where: { id: pendingBeforeMove.id },
      }),
    ).toMatchObject({
      state: "REQUESTED",
      expiresAt: new Date(moved.startsAt),
    });
    const scheduledJobs = await env.db.$queryRaw<{ task: string }[]>`
      SELECT data->>'task' AS task FROM pgboss.job
      WHERE name = 'gemeinde-service-reminder'
        AND data->>'id' = ${pendingBeforeMove.id}
        AND (
          (data->>'task' = 'expire' AND start_after = ${new Date(moved.startsAt)})
          OR (data->>'task' = 'remind' AND start_after = ${pendingBeforeMove.expiresAt})
        )
      ORDER BY task
    `;
    expect(scheduledJobs).toEqual([{ task: "expire" }, { task: "remind" }]);
    const mail = await mailText(
      env.mailUrl,
      "helferin@example.test",
      "Termin geändert: Integration Sonntag",
    );
    expect(mail).toContain("Gemeindehaus Test");
    expect(
      await matchingMail(
        env.mailUrl,
        "helferin@example.test",
        "Termin geändert: Integration Sonntag",
      ),
    ).toHaveLength(1);

    const volunteer = await person("Kontaktwechsel");
    await member(team.id, volunteer.id, requireFixture(team.roles[0]).id);
    await office.add("/api/positions/" + sameService + "/request", {
      personId: volunteer.id,
    });
    const sourceRequest = await env.db.assignmentAttempt.findFirstOrThrow({
      where: { positionId: second, personId: helper.id },
    });
    expect(
      (
        await office.call("/api/people/" + volunteer.id + "/merge", "POST", {
          sourceId: helper.id,
          takeFromSource: [],
        })
      ).status,
    ).toBe(409);
    expect(
      await env.db.assignmentAttempt.findUnique({
        where: { id: sourceRequest.id },
      }),
    ).toMatchObject({
      state: "REQUESTED",
      personId: helper.id,
    });
    expect(
      await env.db.person.findUnique({ where: { id: helper.id } }),
    ).toMatchObject({ archivedAt: null });
    const outdatedResponse = tokenFrom(
      await mailText(
        env.mailUrl,
        "kontaktwechsel@example.test",
        "Dienstanfrage: Türdienst",
      ),
    );
    await office.json("/api/people/" + volunteer.id, "PATCH", {
      email: "kontaktwechsel-neu@example.test",
    });
    expect(
      (
        await client().call("/api/service-link/preview", "POST", {
          token: outdatedResponse,
        })
      ).status,
    ).toBe(410);
    expect(
      await env.db.position.findUnique({ where: { id: sameService } }),
    ).toMatchObject({ state: "OPEN" });

    const agendaRoute = "/api/events/" + event.id + "/agenda";
    const agendaPoint = {
      id: randomUUID(),
      title: "Begrüßung",
      duration: 5,
      notes: "",
      song: null,
      tasks: [
        { title: "Aushang", personId: helper.id },
        { title: "Empfang", personId: helper.id },
        { title: "Raum vorbereiten", personId: volunteer.id },
        { title: "Material verteilen", personId: null },
      ],
    };
    await office.json(agendaRoute, "PATCH", {
      revision: 0,
      items: [agendaPoint],
    });
    const kept = await person("Behalten");
    const historyRoute = "/api/groups/" + team.id + "/members";
    const sourcePeriod = await office.add(historyRoute, {
      personId: helper.id,
      roleId: requireFixture(team.roles[0]).id,
      state: "ACTIVE",
      validFrom: "2020-01-01",
      validTo: "2020-04-01",
    });
    const keptPeriod = await office.add(historyRoute, {
      personId: kept.id,
      roleId: requireFixture(team.roles[0]).id,
      state: "LEFT",
      validFrom: "2020-02-01",
      validTo: "2020-03-01",
    });
    await office.add("/api/people/" + kept.id + "/merge", {
      sourceId: helper.id,
      takeFromSource: ["email"],
    });
    expect(await office.json(agendaRoute)).toMatchObject({
      revision: 2,
      items: [
        {
          ...agendaPoint,
          tasks: [
            { title: "Aushang", personId: kept.id },
            { title: "Empfang", personId: kept.id },
            { title: "Raum vorbereiten", personId: volunteer.id },
            { title: "Material verteilen", personId: null },
          ],
        },
      ],
    });
    expect(
      (await office.call(agendaRoute, "PATCH", { revision: 1, items: [] }))
        .status,
    ).toBe(409);
    const activity = "/api/people/" + kept.id + "/activity";
    expect(await office.json(activity)).toMatchObject({
      memberships: expect.arrayContaining([
        expect.objectContaining({
          groupName: teamName,
          state: "ACTIVE",
          validFrom: day,
          validTo: null,
        }),
      ]) as unknown,
      assignments: expect.arrayContaining([
        expect.objectContaining({
          eventId: event.id,
          state: "ACCEPTED",
          serviceName: "Türdienst",
        }),
        expect.objectContaining({ eventId: event.id, state: "REQUESTED" }),
      ]) as unknown,
    });
    expect(await office.json("/api/people/" + helper.id + "/activity")).toEqual(
      {
        memberships: [],
        assignments: [],
      },
    );
    const viewer = await person("Aktivitaetsansicht");
    const viewerScope = await group("Aktivitätsleser", "USER");
    await member(
      viewerScope.id,
      viewer.id,
      requireFixture(viewerScope.roles[0]).id,
    );
    const simulate = { "x-simulate-person": viewer.id };
    expect(
      (await office.call(activity, "GET", undefined, simulate)).status,
    ).toBe(403);
    await grant(viewerScope.id, "person.read");
    const withoutScopes = await office.call(
      activity,
      "GET",
      undefined,
      simulate,
    );
    expect(withoutScopes.status).toBe(200);
    expect(await withoutScopes.json()).toEqual({
      memberships: [],
      assignments: [],
    });
    await grant(viewerScope.id, "service.read", "EVENT_GROUP", eventGroup.id);
    const withServiceScope = await office.call(
      activity,
      "GET",
      undefined,
      simulate,
    );
    expect(withServiceScope.status).toBe(200);
    expect(await withServiceScope.json()).toMatchObject({
      memberships: [],
      assignments: [{ eventId: event.id }, { eventId: event.id }],
    });
    const membershipHistory = await env.db.membership.findMany({
      where: { personId: kept.id, groupId: team.id, archivedAt: null },
      orderBy: { validFrom: "asc" },
    });
    expect(
      membershipHistory.map(({ validFrom, validTo, state }) => [
        validFrom.toISOString().slice(0, 10),
        validTo?.toISOString().slice(0, 10) ?? null,
        state,
      ]),
    ).toEqual([
      ["2020-01-01", "2020-04-01", "ACTIVE"],
      [day, null, "ACTIVE"],
    ]);
    expect(requireFixture(membershipHistory[0]).id).toBe(sourcePeriod.id);
    expect(
      await env.db.membership.findUnique({ where: { id: keptPeriod.id } }),
    ).toMatchObject({
      archivedAt: expect.any(Date) as unknown,
    });
    expect(
      await env.db.assignmentAttempt.count({
        where: { personId: kept.id, positionId: { in: [first, second] } },
      }),
    ).toBe(2);
    expect(
      await env.db.person.findUnique({ where: { id: helper.id } }),
    ).toMatchObject({
      mergedIntoId: kept.id,
      archivedAt: expect.any(Date) as unknown,
    });

    const externalCampus = await office.add("/api/admin/directory/campuses", {
      name: "Entfernter Standort",
    });
    const externalTeam = await group("Entferntes Team", "TEAM", {
      campusId: externalCampus.id,
    });
    const externalPerson = await person("Standortfremd");
    await member(
      externalTeam.id,
      externalPerson.id,
      requireFixture(externalTeam.roles[0]).id,
    );
    const changeService = {
      name: "Türdienst",
      teamId: externalTeam.id,
      categoryId: category.id,
    };
    await office.json("/api/services/" + service.id, "PATCH", changeService);
    expect(
      await office.json("/api/positions/" + sameService + "/candidates"),
    ).toEqual([]);
    expect(
      (
        await office.call(
          "/api/positions/" + sameService + "/request",
          "POST",
          { personId: externalPerson.id },
        )
      ).status,
    ).toBe(404);
    await office.json("/api/services/" + service.id, "PATCH", {
      ...changeService,
      teamId: team.id,
    });

    await office.add("/api/positions/" + sameService + "/request", {
      personId: volunteer.id,
    });
    const delayedToken = tokenFrom(
      await mailText(
        env.mailUrl,
        "kontaktwechsel-neu@example.test",
        "Dienstanfrage: Türdienst",
      ),
    );
    await env.db.assignmentAttempt.update({
      where: { digest: digest(delayedToken) },
      data: { expiresAt: new Date(0) },
    });
    const latest = {
      ...moved,
      startsAt: new Date(+new Date(moved.startsAt) + 3600000).toISOString(),
      endsAt: new Date(+new Date(moved.endsAt) + 3600000).toISOString(),
    };
    await office.json("/api/events/" + event.id, "PATCH", latest);
    expect(
      (
        await client().call("/api/service-link/preview", "POST", {
          token: delayedToken,
        })
      ).status,
    ).toBe(410);
    expect(
      await env.db.position.findUnique({ where: { id: sameService } }),
    ).toMatchObject({ state: "OPEN" });
    // The expired service request is no longer active, but the person still
    // owns the agenda task "Raum vorbereiten" and must receive one notice.
    await mailText(
      env.mailUrl,
      "kontaktwechsel-neu@example.test",
      "Termin geändert: Integration Sonntag",
    );
    await expect
      .poll(
        async () =>
          (
            await env.db.outboundMail.findUnique({
              where: { key: "schedule:" + event.id + ":2:" + volunteer.id },
            })
          )?.sentAt,
      )
      .toBeInstanceOf(Date);
    expect(
      await matchingMail(
        env.mailUrl,
        "kontaktwechsel-neu@example.test",
        "Termin geändert: Integration Sonntag",
      ),
    ).toHaveLength(1);
    const scheduleMail = (version: number) =>
      env.db.outboundMail.findUnique({
        where: { key: "schedule:" + event.id + ":" + version + ":" + kept.id },
      });
    await expect
      .poll(async () => (await scheduleMail(2))?.sentAt)
      .toBeInstanceOf(Date);
    const rejectedBefore = env.smtp.refused;
    env.smtp.blocked = true;
    try {
      await office.json("/api/events/" + event.id, "PATCH", {
        ...moved,
        title: "Zwischenstand",
      });
      await expect.poll(() => env.smtp.refused).toBeGreaterThan(rejectedBefore);
      await office.json("/api/events/" + event.id, "PATCH", {
        ...latest,
        title: "Endstand",
      });
    } finally {
      env.smtp.blocked = false;
    }
    await expect
      .poll(async () => (await scheduleMail(3))?.canceledAt, { timeout: 18000 })
      .toBeInstanceOf(Date);
    await expect
      .poll(async () => (await scheduleMail(4))?.sentAt, { timeout: 18000 })
      .toBeInstanceOf(Date);
    expect(
      await matchingMail(
        env.mailUrl,
        "helferin@example.test",
        "Termin geändert: Zwischenstand",
      ),
    ).toHaveLength(0);
    const withdrawal = await office.call(
      "/api/positions/" + first + "/withdraw",
      "POST",
    );
    expect(withdrawal.status).toBe(201);
    expect(
      await env.db.position.findUnique({ where: { id: first } }),
    ).toMatchObject({ state: "OPEN" });

    const remaining = await env.db.assignmentAttempt.findFirst({
      where: {
        position: { eventId: event.id },
        state: { in: ["REQUESTED", "ACCEPTED"] },
      },
    });
    if (!remaining)
      await office.add("/api/positions/" + first + "/request", {
        personId: kept.id,
      });
    await office.json("/api/events/" + event.id + "/archive", "PATCH");
    expect(
      await env.db.assignmentAttempt.count({
        where: {
          position: { eventId: event.id },
          state: { in: ["REQUESTED", "ACCEPTED"] },
        },
      }),
    ).toBe(0);
  });

  // Run the mail-producing stress case after tests that wait for individual messages.
  it("begrenzt die Simulation auf eigene Rechte und widerruft Abos beim Passwort-Reset", async () => {
    const simulator = await person("Simulantin");
    const plain = await person("Ohnerechte");
    const simulators = await group("Simulation delegiert", "USER");
    await member(
      simulators.id,
      simulator.id,
      requireFixture(simulators.roles[0]).id,
    );
    await grant(simulators.id, "access.simulate");
    await invite(simulator.id, "simulantin@example.test");
    const browser = await login("simulantin@example.test");
    const admin = await office.json<{ personId: string }>("/api/auth/me");

    const elevated = await browser.call("/api/auth/me", "GET", undefined, {
      "x-simulate-person": admin.personId,
    });
    expect(elevated.status).toBe(403);
    const lower = await browser.call("/api/auth/me", "GET", undefined, {
      "x-simulate-person": plain.id,
    });
    expect(lower.status).toBe(200);
    expect(await lower.json()).toMatchObject({ simulation: true });

    const feed = await browser.add<{ id: string; url: string }>(
      "/api/calendar/feeds",
      {
        eventGroupId: null,
      },
    );
    const path = new URL(feed.url).pathname;
    expect((await client().call(path)).status).toBe(200);
    await client().add("/api/auth/reset-request", {
      email: "simulantin@example.test",
    });
    await client().add("/api/auth/reset", {
      token: tokenFrom(
        await mailText(
          env.mailUrl,
          "simulantin@example.test",
          "Passwort zurücksetzen",
        ),
      ),
      password: "Neues-Simulationspasswort-1",
    });
    expect((await client().call(path)).status).toBe(404);
  });

  it("meldet bei parallelen Freigaben überlappender Anfragen einen Buchungskonflikt", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Parallele Freigaben",
    });
    const approvers = await group("Freigabetest", "TEAM", {
      campusId: campus.id,
    });
    const resource = await office.add("/api/resources", {
      name: "Testfahrzeug",
      campusId: campus.id,
      kind: "VEHICLE",
      mode: "APPROVAL",
      approvalGroupId: approvers.id,
      venueId: null,
    });
    for (let iteration = 0; iteration < 100; iteration++) {
      const startsAt = new Date(+new Date(futureStart) + iteration * 3600000);
      const endsAt = new Date(+startsAt + 3600000);
      const { id: first } = await office.add("/api/resources/bookings", {
        resourceId: resource.id,
        startsAt,
        endsAt,
      });
      const { id: second } = await office.add("/api/resources/bookings", {
        resourceId: resource.id,
        startsAt,
        endsAt,
      });
      const decisions = await Promise.all(
        [first, second].map((id) =>
          office.call("/api/resources/bookings/" + id, "PATCH", {
            status: "CONFIRMED",
          }),
        ),
      );
      expect(
        decisions.map(({ status }) => status).sort(),
        `Freigaberunde ${iteration + 1}`,
      ).toEqual([200, 409]);
      const rejected = requireFixture(
        decisions.find(({ status }) => status === 409),
      );
      expect(await rejected.json()).toMatchObject({
        error: {
          code: "conflict",
          message: "Die Ressource ist in diesem Zeitraum bereits belegt.",
        },
      });
      const persisted = await env.db.booking.findMany({
        where: { id: { in: [first, second] } },
        select: { status: true },
      });
      expect(persisted.map(({ status }) => status).sort()).toEqual([
        "CONFIRMED",
        "REQUESTED",
      ]);
    }
  });
});

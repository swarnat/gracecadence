import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ADMIN } from "./environment";
import { Database } from "../src/database";
import { eventInclude } from "../src/event-view";
import { findAssignablePosition } from "../src/service-planning-store";
import { apiTest } from "./support/api";

const { env } = apiTest();

describe("Datenbankzugriff nach Moduleigentum", () => {
  let db: Database;
  beforeAll(() => {
    vi.stubEnv("DATABASE_URL", env.databaseUrl);
    db = new Database();
  });
  afterAll(async () => {
    await db.onApplicationShutdown();
    vi.unstubAllEnvs();
  });
  it("erzwingt beim Schreiben das Dateneigentum des Moduls", async () => {
    const id = randomUUID();
    const data = { id, firstName: "Prisma", lastName: "Modultest" };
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
  });

  it("rollt eine gemeinsam genutzte Schreibtransaktion vollständig zurück", async () => {
    const id = randomUUID();
    const data = { id, firstName: "Prisma", lastName: "Modultest" };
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
  });

  it("begrenzt vertrauliche Konto-, Mail- und Auditdaten auch in Prisma-Relationen", async () => {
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
  });

  it("beschränkt alle Modellabfragen auf den Eigentümer und freigegebene Lesemodelle", async () => {
    await expect(db.client.event.count()).rejects.toThrow(
      "Database read of Event requires the events owner",
    );
    await expect(db.readClient("events").documentFile.count()).rejects.toThrow(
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
  });
});

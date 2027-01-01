import type { SavedView } from "@prisma/client";
import type {
  MessagePreview,
  SentMessage,
  SentMessageDetails,
} from "@gemeinde/contracts/messaging";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { mailText } from "./mailbox";
import { apiTest } from "./support/api";
import { runDailyJob } from "./support/daily-job";
import { waitFor } from "./support/wait";

const { env, office, person, group, member, grant, invite, login } = apiTest();
type Group = Awaited<ReturnType<typeof group>>;
type Client = Pick<typeof office, "json" | "call" | "add">;
type Recipient = { id: string; email: string | null; hasAddress: boolean };

const base = "/api/mail";
const leading = ({ roles }: Group) =>
  requireFixture(roles.find(({ name }) => name === "Leitung"));
const recipients = (client: Client, query: string) =>
  client.json<Recipient[]>(`${base}/recipients?${query}`);
const idsOf = async (client: Client, query: string) =>
  (await recipients(client, query)).map(({ id }) => id).sort();
const messages = async (client: Client) =>
  (await client.json<{ messages: SentMessage[] }>(base + "/messages")).messages;
const messageOf = async (client: Client, subject: string) =>
  requireFixture(
    (await messages(client)).find((entry) => entry.subject === subject),
  );

/** Leads one group and may write to its members. */
async function sender(name: string, own: Group, level = 3) {
  const { id } = await person(name);
  const email = name.toLowerCase() + "@example.test";
  await invite(id, email);
  const rights = await group("Rechte " + name, "USER");
  await member(rights.id, id, requireFixture(rights.roles[0]).id);
  await member(own.id, id, leading(own).id);
  await grant(rights.id, "group.read", "GROUP", own.id);
  await grant(rights.id, "person.read", "GROUP", own.id, level);
  await grant(rights.id, "mail.send", "GROUP", own.id);
  return { id, client: await login(email) };
}

describe("Rundmails und Serienbriefe", () => {
  it("wählt Leitungen über eine Ansicht, aber nur sichtbare", async () => {
    const [own, other] = [await group("Mailchor"), await group("Mailband")];
    const leader = await sender("Mailleitung", own);
    const plain = await person("Mailsänger", "mailsaenger@example.test");
    const role = requireFixture(
      own.roles.find(({ name }) => name !== "Leitung"),
    );
    await member(own.id, plain.id, role.id);
    const foreign = await person("Mailfremd");
    await member(other.id, foreign.id, leading(other).id);
    const view = await leader.client.add<SavedView>("/api/people/views", {
      name: "Alle Leitungen",
      filters: { role: "Leitung" },
      columns: [],
    });
    expect(await idsOf(leader.client, "viewId=" + view.id)).toEqual([
      leader.id,
    ]);
    expect(await idsOf(leader.client, "role=Leitung")).toEqual([leader.id]);
    expect(await idsOf(leader.client, "groupId=" + own.id)).toEqual(
      [leader.id, plain.id].sort(),
    );
    const everywhere = await idsOf(office, "role=Leitung");
    expect(everywhere).toEqual(expect.arrayContaining([leader.id, foreign.id]));
    expect(everywhere).not.toContain(plain.id);
    // Views belong to whoever saved them.
    expect(
      (await office.call(`${base}/recipients?viewId=${view.id}`)).status,
    ).toBe(404);
  });

  it("zeigt die Vorschau mit den eigenen Rechten und protokolliert den Versand", async () => {
    const choir = await group("Mailvorschau");
    const leader = await sender("Mailvorschau", choir);
    const reader = await person("Mailleser", undefined, {
      phone: "030 55",
      officeNote: "Vertraulich",
    });
    await member(choir.id, reader.id, leading(choir).id);
    const text = "Hallo {{Vorname}}, {{Telefon}} {{officeNote}}";
    const preview = await leader.client.json<MessagePreview>(
      base + "/preview",
      "POST",
      { channel: "EMAIL", personId: reader.id, subject: "Probe", text },
    );
    expect(preview).toEqual({
      to: "mailleser@example.test",
      subject: "Probe",
      text: "Hallo Mailleser, 030 55 ",
      missing: ["officeNote"],
    });
    const stranger = await person("Mailstranger");
    const refused = await leader.client.call(base + "/preview", "POST", {
      channel: "EMAIL",
      personId: stranger.id,
      subject: "Probe",
      text,
    });
    expect(refused.status).toBe(404);

    await leader.client.json(base + "/messages", "POST", {
      personIds: [reader.id],
      subject: "Probe Protokoll",
      text,
    });
    await mailText(env.mailUrl, "mailleser@example.test", "Probe Protokoll");
    const sent = await waitFor(async () => {
      const entry = await messageOf(leader.client, "Probe Protokoll");
      return entry.deliveries.SENT ? entry : null;
    }, "Die E-Mail gilt nicht als zugestellt");
    expect(sent).toMatchObject({ channel: "EMAIL", recipients: 1 });
    const details = `${base}/messages/${sent.id}`;
    expect(await leader.client.json<SentMessageDetails>(details)).toMatchObject(
      { text, recipients: [{ person: { id: reader.id }, state: "SENT" }] },
    );
    // Even the office sees only messages of its own.
    expect((await office.call(details)).status).toBe(404);
  });

  it("druckt Briefe für Personen ohne E-Mail und löscht sie wieder", async () => {
    const choir = await group("Briefchor");
    const leader = await sender("Briefleitung", choir);
    const paper = await person("Briefempfang", undefined, {
      email: null,
      address: "Uferweg 3, 12345 Fluss",
    });
    await member(choir.id, paper.id, leading(choir).id);
    expect(await idsOf(leader.client, "groupId=" + choir.id)).toEqual([
      leader.id,
    ]);
    expect(
      await recipients(leader.client, `groupId=${choir.id}&channel=LETTER`),
    ).toContainEqual(
      expect.objectContaining({ id: paper.id, email: null, hasAddress: true }),
    );
    const { id } = await leader.client.add(base + "/letters", {
      personIds: [paper.id, leader.id],
      subject: "Einladung",
      text: "Liebe {{Vorname}}",
    });
    const file = `${base}/letters/${id}/serienbriefe.pdf`;
    const response = await waitFor(async () => {
      const answer = await leader.client.call(file);
      return answer.ok && answer;
    }, "Die Briefe fehlen");
    expect(response.headers.get("content-type")).toContain("application/pdf");
    const pdf = await PDFDocument.load(await response.arrayBuffer());
    expect(pdf.getPageCount()).toBe(2);
    expect((await office.call(file)).status).toBe(404);
    expect(await messageOf(leader.client, "Einladung")).toMatchObject({
      letters: "READY",
      deliveries: {},
    });

    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await env.db.letterFile.updateMany({ data: { createdAt: old } });
    await env.db.sentMessage.updateMany({
      where: { id },
      data: { createdAt: old },
    });
    await runDailyJob(env.databaseUrl, "gemeinde-message-cleanup");
    expect((await leader.client.call(file)).status).toBe(404);
    expect(await messageOf(leader.client, "Einladung")).toMatchObject({
      letters: "DELETED",
    });
  });

  it("nimmt niemanden in die Briefe auf, der währenddessen gelöscht wird", async () => {
    const choir = await group("Briefloeschung");
    const leader = await sender("Briefloeschung", choir);
    const erased = await person("Briefgeloescht");
    await member(choir.id, erased.id, leading(choir).id);
    const id = await env.db.$transaction(
      async (tx) => {
        // Printing needs the name of the parish and waits here, after the
        // worker has read the recipients.
        await tx.$executeRaw`LOCK TABLE "Settings" IN ACCESS EXCLUSIVE MODE`;
        const message = await leader.client.add(base + "/letters", {
          personIds: [erased.id, leader.id],
          subject: "Gelöscht",
          text: "Hallo {{Vorname}}",
        });
        await waitFor(async () => {
          const waiting = await env.db.$queryRaw<unknown[]>`
            SELECT 1 FROM pg_locks WHERE NOT granted
            AND relation = '"Settings"'::regclass`;
          return !!waiting.length;
        }, "Der Druck hat nicht begonnen");
        await env.db.sentMessageRecipient.deleteMany({
          where: { messageId: message.id, personId: erased.id },
        });
        return message.id;
      },
      { timeout: 30_000 },
    );
    const { content } = await waitFor(
      () => env.db.letterFile.findUnique({ where: { messageId: id } }),
      "Die Briefe fehlen",
    );
    expect((await PDFDocument.load(content)).getPageCount()).toBe(1);
  });

  it("druckt Briefe neu, wenn jemand daraus gelöscht wird", async () => {
    const choir = await group("Briefneudruck");
    const leader = await sender("Briefneudruck", choir);
    const [first, second] = [
      await person("Briefneueins"),
      await person("Briefneuzwei"),
    ];
    for (const { id } of [first, second])
      await member(choir.id, id, leading(choir).id);
    const { id: messageId } = await leader.client.add(base + "/letters", {
      personIds: [first.id, second.id],
      subject: "Neudruck",
      text: "Hallo {{Vorname}}",
    });
    const printed = (pages: number) =>
      waitFor(async () => {
        const file = await env.db.letterFile.findUnique({
          where: { messageId },
        });
        if (!file) return false;
        const pdf = await PDFDocument.load(file.content);
        return pdf.getPageCount() === pages;
      }, `Es gibt keine ${pages} Briefe`);
    const erase = async (id: string) => {
      await office.json(`/api/people/${id}/archive`, "PATCH", {
        archived: true,
      });
      await office.json("/api/people/" + id, "DELETE");
    };
    await printed(2);
    await erase(first.id);
    await printed(1);
    await erase(second.id);
    expect(await messageOf(leader.client, "Neudruck")).toMatchObject({
      letters: "DELETED",
      recipients: 0,
    });
  });
});

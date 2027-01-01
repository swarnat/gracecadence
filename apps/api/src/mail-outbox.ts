import { features } from "./config";
import { randomUUID } from "node:crypto";
import { Logger } from "@nestjs/common";
import type { DeliveryState } from "@gemeinde/contracts/messaging";
import type { OutboundMail } from "@prisma/client";
import { z } from "zod";
import type { Database } from "./database";
import { MAIL_RETRY_LIMIT, queueNames, type JobQueue } from "./job-queue";
import type { MailKind } from "./mail-kinds";
import type { MailContents, MailTransport } from "./mail-transport";
import { seal, unseal } from "./primitives";

/** A queued message as it is sealed in OutboundMail.encrypted. */
export const queuedMessage = z.object({
  to: z.string(),
  subject: z.string(),
  text: z.string(),
  recipientId: z.string().optional(),
  /** Records it is about, for the module that checks it before delivery. */
  about: z.string().array().optional(),
});
export type Message = z.infer<typeof queuedMessage>;
export type MailRecipient = Pick<Message, "to" | "recipientId" | "about">;
/** Whether a mail may go out, or what it has to say by now. */
export type Verdict = boolean | MailContents;

/** Mails of older versions carry the recipient in this key prefix. */
const legacyMessagePrefix = "message:";

const undelivered = { sentAt: null, failedAt: null, canceledAt: null };

type DeliveryCheck = (
  key: string,
  message: MailRecipient,
  now: Date,
) => Promise<Verdict> | null;

/**
 * Renders the current text of a mail queued for a module record, such as a
 * service request. Returns null when the mail is no longer current.
 */
export type CurrentMessage = (
  mail: { key: string; attemptId: string },
  queued: Message,
  now: Date,
) => Promise<Message | null>;

function deliveryStateOf(
  mail: Pick<OutboundMail, "sentAt" | "failedAt" | "canceledAt">,
): DeliveryState {
  if (mail.sentAt) return "SENT";
  if (mail.failedAt) return "FAILED";
  return mail.canceledAt ? "CANCELED" : "WAITING";
}

/** Stores queued mails, delivers them and records their outcome. */
export class MailOutbox {
  private readonly logger = new Logger(MailOutbox.name);
  private readonly deliveryChecks: DeliveryCheck[] = [];
  private currentMessage?: CurrentMessage;

  constructor(
    private readonly db: Database,
    private readonly jobs: JobQueue,
    private readonly transport: MailTransport,
    private readonly secret: () => string,
  ) {}

  /**
   * A module decides whether a queued mail of its kind is still current, or
   * writes it anew. Mails of other kinds are delivered while their recipient
   * is active.
   */
  registerDeliveryCheck<Field extends string>(
    kind: MailKind<Field>,
    check: (
      parts: Record<Field, string>,
      recipient: MailRecipient,
      now: Date,
    ) => Promise<Verdict>,
  ) {
    this.deliveryChecks.push((key, message, now) => {
      const parts = kind.parse(key);
      if (parts) return check(parts, message, now);
      // A key of this kind that does not parse is never delivered.
      return key.startsWith(kind.prefix + ":") ? Promise.resolve(false) : null;
    });
  }

  /** The module that owns OutboundMail.attemptId renders those mails anew. */
  registerCurrentMessage(render: CurrentMessage) {
    this.currentMessage = render;
  }

  async start() {
    await this.jobs.workEach<{ id: string }>(queueNames.mail, async (job) => {
      try {
        await this.deliver(job.data.id);
      } catch (error) {
        if (job.retryCount >= MAIL_RETRY_LIMIT)
          await this.markFailed(job.data.id);
        throw error;
      }
    });
    await this.jobs.workEach<{ id: string }>(queueNames.failedMail, (job) =>
      this.markFailed(job.data.id),
    );
  }

  async enqueue(key: string, message: Message, attemptId?: string) {
    await this.db.joinOwnedWrite("mail", async (tx) => {
      const previous = await tx.outboundMail.findUnique({ where: { key } });
      if (previous && !previous.failedAt) return;
      const data = {
        attemptId,
        queuedAt: new Date(),
        encrypted: seal(this.secret(), JSON.stringify(message)),
      };
      const { id } = previous
        ? await tx.outboundMail.update({
            where: { id: previous.id },
            data: { ...data, id: randomUUID(), failedAt: null },
          })
        : await tx.outboundMail.create({ data: { key, ...data } });
      await this.jobs.sendInTransaction(queueNames.mail, { id });
    });
  }

  countFailures(since: Date) {
    return this.db
      .readClient("mail")
      .outboundMail.count({ where: { failedAt: { gte: since } } });
  }

  /** Mails whose keys start with the prefix never go out if they still wait. */
  async cancelWaiting(prefix: string) {
    await this.db.joinOwnedWrite("mail", ({ outboundMail }) =>
      outboundMail.updateMany({
        where: { key: { startsWith: prefix }, ...undelivered },
        data: { canceledAt: new Date(), encrypted: "" },
      }),
    );
  }

  /** What became of the mails whose keys start with one of the prefixes. */
  async deliveries(prefixes: string[]) {
    if (!prefixes.length) return new Map<string, DeliveryState>();
    const mails = await this.db.readClient("mail").outboundMail.findMany({
      where: {
        OR: prefixes.map((prefix) => ({ key: { startsWith: prefix } })),
      },
      select: { key: true, sentAt: true, failedAt: true, canceledAt: true },
    });
    return new Map(mails.map((mail) => [mail.key, deliveryStateOf(mail)]));
  }

  /** Whether mails whose keys start with the prefix still wait. */
  async areWaiting(prefix: string) {
    const mail = await this.db.readClient("mail").outboundMail.findFirst({
      where: {
        key: { startsWith: prefix },
        ...undelivered,
      },
      select: { id: true },
    });
    return !!mail;
  }

  async failed(key: string) {
    const row = await this.db.readClient("mail").outboundMail.findUnique({
      where: { key },
      select: { failedAt: true },
    });
    return !!row?.failedAt;
  }

  private async markFailed(id: string) {
    const changed = await this.db.writeOwned("mail", null, ({ outboundMail }) =>
      outboundMail.updateMany({
        where: { id, ...undelivered },
        data: { failedAt: new Date(), encrypted: "" },
      }),
    );
    if (changed.count)
      this.logger.error("E-Mail endgültig fehlgeschlagen: " + id);
  }

  private async settle(id: string, outcome: "sentAt" | "canceledAt") {
    const at = new Date();
    const data =
      outcome === "sentAt"
        ? { sentAt: at, encrypted: "" }
        : { canceledAt: at, encrypted: "" };
    await this.db.writeOwned("mail", null, (tx) =>
      tx.outboundMail.update({ where: { id }, data }),
    );
  }

  private async deliver(id: string) {
    const mail = await this.db.readOwned("mail", ({ outboundMail }) =>
      outboundMail.findUnique({ where: { id } }),
    );
    if (!mail || mail.sentAt || mail.canceledAt || mail.failedAt) return;
    const queued = queuedMessage.parse(
      JSON.parse(unseal(this.secret(), mail.encrypted)),
    );
    const message = await this.currentVersion(mail, queued);
    if (!message) {
      await this.settle(id, "canceledAt");
      return;
    }
    await this.transport.send({ id, ...message });
    await this.settle(id, "sentAt");
  }

  private async currentVersion(
    mail: OutboundMail,
    queued: Message,
  ): Promise<(Message & MailContents) | null> {
    const now = new Date();
    if (mail.attemptId && this.currentMessage)
      return this.currentMessage(
        { key: mail.key, attemptId: mail.attemptId },
        queued,
        now,
      );
    const verdict = await this.verdict(mail.key, queued, now);
    if (typeof verdict === "object") return { ...queued, ...verdict };
    return verdict ? queued : null;
  }

  private async verdict(
    key: string,
    message: Message,
    now: Date,
  ): Promise<Verdict> {
    if (!features.modules.resources && key.startsWith("booking:")) return false;
    for (const check of this.deliveryChecks) {
      const result = check(key, message, now);
      if (result) return result;
    }
    // The recipient is also present in the keys of messages queued by older versions.
    const personId =
      message.recipientId ??
      (key.startsWith(legacyMessagePrefix) ? key.split(":").at(-1) : undefined);
    if (!personId) return true;
    const recipient = await this.db.readClient("mail").person.findFirst({
      where: { id: personId, archivedAt: null, email: message.to },
      select: { id: true },
    });
    return !!recipient;
  }
}

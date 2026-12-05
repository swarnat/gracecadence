import { randomUUID } from "node:crypto";
import {
  Injectable,
  Logger,
  OnModuleInit,
  BeforeApplicationShutdown,
} from "@nestjs/common";
import { fromPrisma, PgBoss } from "pg-boss";
import nodemailer from "nodemailer";
import type { Appointment, OutboundMail, Venue } from "@prisma/client";
import { AppConfig } from "./config";
import { Database } from "./database";
import type { MailKind } from "./mail-kinds";
import { seal, serviceResponseToken, unseal } from "./primitives";

const MAIL = "gemeinde-mail";
const FAILED_MAIL = "gemeinde-mail-failed";
const MAIL_RETRY_LIMIT = 5;
const REMINDERS = "gemeinde-service-reminder";
const SWAPS = "gemeinde-service-swap-expiration";

type Message = {
  to: string;
  subject: string;
  text: string;
  recipientId?: string;
};

type ScheduledAppointment = Appointment & { venue: Venue };

export type MailRecipient = Pick<Message, "to" | "recipientId">;
type DeliveryCheck = (
  key: string,
  message: MailRecipient,
  now: Date,
) => Promise<boolean> | null;

const scheduleFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "full",
  timeStyle: "short",
  timeZone: "Europe/Berlin",
});

export function describeAppointment(appointment: ScheduledAppointment) {
  return (
    scheduleFormat.format(appointment.startsAt) +
    " – " +
    scheduleFormat.format(appointment.endsAt) +
    "\n" +
    [appointment.venue.name, appointment.venue.room, appointment.venue.address]
      .filter(Boolean)
      .join(" · ")
  );
}

@Injectable()
export class Mail implements OnModuleInit, BeforeApplicationShutdown {
  private readonly logger = new Logger(Mail.name);
  private boss?: PgBoss;
  private transport?: ReturnType<typeof nodemailer.createTransport>;

  private get queue() {
    if (!this.boss)
      throw new Error("Die Mail-Warteschlange wurde nicht gestartet.");
    return this.boss;
  }

  private get smtp() {
    if (!this.transport)
      throw new Error("Der Mail-Transport wurde nicht gestartet.");
    return this.transport;
  }

  constructor(
    private readonly config: AppConfig,
    private readonly db: Database,
  ) {}

  private readonly deliveryChecks: DeliveryCheck[] = [];

  /**
   * A module decides whether a queued mail of its kind is still current. Mails
   * of other kinds are delivered while their recipient is active.
   */
  registerDeliveryCheck<Field extends string>(
    kind: MailKind<Field>,
    check: (
      parts: Record<Field, string>,
      recipient: MailRecipient,
      now: Date,
    ) => Promise<boolean>,
  ) {
    this.deliveryChecks.push((key, message, now) => {
      const parts = kind.parse(key);
      if (parts) return check(parts, message, now);
      // A key of this kind that does not parse is never delivered.
      return key.startsWith(kind.prefix + ":") ? Promise.resolve(false) : null;
    });
  }

  async onModuleInit() {
    const env = this.config.env;
    const secure = env.SMTP_SECURE === "true";
    const localRelay = ["localhost", "127.0.0.1", "::1"].includes(
      env.SMTP_HOST,
    );
    this.transport = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure,
      requireTLS:
        !secure &&
        (!localRelay || !!env.SMTP_USER || env.SMTP_REQUIRE_TLS === "true"),
      disableFileAccess: true,
      disableUrlAccess: true,
      auth: env.SMTP_USER
        ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
        : undefined,
      connectionTimeout: 8000,
      socketTimeout: 15000,
    });
    this.boss = new PgBoss({ connectionString: env.DATABASE_URL });
    this.boss.on("error", () =>
      this.logger.error("Fehler in der Job-Warteschlange."),
    );
    await this.boss.start();
    await this.boss.createQueue(FAILED_MAIL);
    await this.boss.createQueue(MAIL, {
      retryLimit: MAIL_RETRY_LIMIT,
      retryDelay: 5,
      retryBackoff: true,
      deadLetter: FAILED_MAIL,
    });
    await this.boss.updateQueue(MAIL, { deadLetter: FAILED_MAIL });
    await this.boss.createQueue(REMINDERS, {
      retryLimit: 5,
      retryDelay: 5,
      retryBackoff: true,
    });
    await this.boss.work<{ id: string }>(
      MAIL,
      { pollingIntervalSeconds: 1 },
      async (jobs) => {
        for (const job of jobs) {
          try {
            await this.deliver(job.data.id);
          } catch (error) {
            if (job.retryCount >= MAIL_RETRY_LIMIT)
              await this.markFailed(job.data.id);
            throw error;
          }
        }
      },
    );
    await this.boss.work<{ id: string }>(
      FAILED_MAIL,
      { pollingIntervalSeconds: 1 },
      async (jobs) => {
        for (const job of jobs) await this.markFailed(job.data.id);
      },
    );
  }

  async beforeApplicationShutdown() {
    await this.boss?.stop({ graceful: true, timeout: 10000 });
    this.transport?.close();
  }

  async reminders(
    handler: (attemptId: string, task: "expire" | "remind") => Promise<void>,
  ) {
    await this.queue.work<{ id: string; task: "expire" | "remind" }>(
      REMINDERS,
      { pollingIntervalSeconds: 1 },
      async (jobs) => {
        for (const job of jobs) await handler(job.data.id, job.data.task);
      },
    );
  }

  async dailySeries(extend: () => Promise<void>) {
    const queue = "gemeinde-calendar-series";
    await this.queue.createQueue(queue, { retryLimit: 5, retryBackoff: true });
    await this.queue.schedule(queue, "15 2 * * *", undefined, {
      tz: "Europe/Berlin",
    });
    await this.queue.work(queue, async () => extend());
  }

  async scheduleReminder(
    id: string,
    startAfter: Date,
    task: "expire" | "remind",
  ) {
    await this.db.joinOwnedWrite("mail", async (tx) => {
      await this.queue.send(
        REMINDERS,
        { id, task },
        { db: fromPrisma(tx), startAfter },
      );
    });
  }

  async swapExpirations(expire: (id: string) => Promise<void>) {
    await this.queue.createQueue(SWAPS, { retryLimit: 5, retryBackoff: true });
    await this.queue.work<{ id: string }>(
      SWAPS,
      { pollingIntervalSeconds: 1 },
      async (jobs) => {
        for (const { data } of jobs) await expire(data.id);
      },
    );
  }

  async scheduleSwap(id: string, expiresAt: Date) {
    await this.db.joinOwnedWrite("mail", async (tx) => {
      await this.queue.send(
        SWAPS,
        { id },
        { db: fromPrisma(tx), startAfter: expiresAt },
      );
    });
  }

  link(path: string, token: string) {
    return new URL(
      path + "#token=" + encodeURIComponent(token),
      this.config.env.APP_URL,
    ).href;
  }

  serviceLink(id: string) {
    return this.link(
      "/dienst-antwort",
      serviceResponseToken(this.config.env.APP_SECRET, id),
    );
  }

  async enqueue(key: string, message: Message, attemptId?: string) {
    await this.db.joinOwnedWrite("mail", async (tx) => {
      const previous = await tx.outboundMail.findUnique({ where: { key } });
      if (previous && !previous.failedAt) return;
      const data = {
        attemptId,
        queuedAt: new Date(),
        encrypted: seal(this.config.env.APP_SECRET, JSON.stringify(message)),
      };
      const { id } = previous
        ? await tx.outboundMail.update({
            where: { id: previous.id },
            data: { ...data, id: randomUUID(), failedAt: null },
          })
        : await tx.outboundMail.create({ data: { key, ...data } });
      await this.queue.send(MAIL, { id }, { db: fromPrisma(tx) });
    });
  }

  serviceMessage(
    to: string,
    id: string,
    service: string,
    appointment: ScheduledAppointment,
    reminder: boolean,
    reconfirm = false,
  ): Message {
    return {
      to,
      subject:
        (reminder
          ? "Erinnerung: "
          : reconfirm
            ? "Erneute Bestätigung: "
            : "Dienstanfrage: ") + service,
      text:
        service +
        " · " +
        appointment.title +
        "\n" +
        describeAppointment(appointment) +
        (reconfirm
          ? "\n\nBitte bestätige deinen Einsatz erneut.\n"
          : "\n\nBitte gib eine Rückmeldung.\n") +
        this.serviceLink(id),
    };
  }

  countFailures(since: Date) {
    return this.db
      .readClient("mail")
      .outboundMail.count({ where: { failedAt: { gte: since } } });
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
        where: { id, sentAt: null, canceledAt: null, failedAt: null },
        data: { failedAt: new Date(), encrypted: "" },
      }),
    );
    if (changed.count)
      this.logger.error("E-Mail endgültig fehlgeschlagen: " + id);
  }

  private async deliver(id: string) {
    const mail = await this.db.readOwned("mail", ({ outboundMail }) =>
      outboundMail.findUnique({ where: { id } }),
    );
    if (!mail || mail.sentAt || mail.canceledAt || mail.failedAt) return;
    const env = this.config.env;
    const queued = JSON.parse(
      unseal(env.APP_SECRET, mail.encrypted),
    ) as Message;
    let message: Message | null = queued;
    if (mail.attemptId) {
      message = await this.currentServiceMessage(
        mail.attemptId,
        queued.to,
        mail.key.startsWith("reminder:"),
      );
    } else if (!(await this.mayDeliver(mail, queued))) {
      message = null;
    }
    if (!message) {
      await this.db.writeOwned("mail", null, (tx) =>
        tx.outboundMail.update({
          where: { id },
          data: { canceledAt: new Date(), encrypted: "" },
        }),
      );
      return;
    }
    try {
      await this.smtp.sendMail({
        to: message.to,
        subject: message.subject,
        text: message.text,
        from: env.MAIL_FROM,
        messageId: "<" + id + "@" + new URL(env.APP_URL).hostname + ">",
      });
    } catch (error) {
      // Only technical codes: SMTP responses may contain addresses.
      const details =
        error && typeof error === "object"
          ? {
              code: "code" in error ? error.code : undefined,
              responseCode:
                "responseCode" in error ? error.responseCode : undefined,
            }
          : {};
      this.logger.warn({
        message: "SMTP-Zustellung fehlgeschlagen.",
        id,
        ...details,
      });
      throw new Error("SMTP-Zustellung fehlgeschlagen.");
    }
    await this.db.writeOwned("mail", null, (tx) =>
      tx.outboundMail.update({
        where: { id },
        data: { sentAt: new Date(), encrypted: "" },
      }),
    );
  }

  private async currentServiceMessage(
    id: string,
    to: string,
    reminder: boolean,
  ) {
    const now = new Date();
    const attempt = await this.db
      .readClient("mail")
      .assignmentAttempt.findFirst({
        where: {
          id,
          state: "REQUESTED",
          supersededAt: null,
          expiresAt: { gt: now },
          person: { archivedAt: null, email: to },
          position: {
            archivedAt: null,
            event: {
              archivedAt: null,
              eventGroup: { archivedAt: null },
              appointment: { archivedAt: null, startsAt: { gt: now } },
            },
          },
        },
        select: {
          reconfirm: true,
          position: {
            select: {
              service: { select: { name: true } },
              event: { select: { appointment: { include: { venue: true } } } },
            },
          },
        },
      });
    if (!attempt) return null;
    return this.serviceMessage(
      to,
      id,
      attempt.position.service.name,
      attempt.position.event.appointment,
      reminder,
      attempt.reconfirm,
    );
  }

  private async mayDeliver(mail: OutboundMail, message: Message) {
    const now = new Date();
    for (const check of this.deliveryChecks) {
      const result = check(mail.key, message, now);
      if (result) return result;
    }
    const db = this.db.readClient("mail");
    // The recipient is also present in the keys of messages queued by older versions.
    const personId =
      message.recipientId ??
      (mail.key.startsWith("message:")
        ? mail.key.split(":").at(-1)
        : undefined);
    return (
      !personId ||
      !!(await db.person.findFirst({
        where: { id: personId, archivedAt: null, email: message.to },
        select: { id: true },
      }))
    );
  }
}

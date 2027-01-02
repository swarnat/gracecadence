import { Logger } from "@nestjs/common";
import { parishTimeZone, second } from "@gemeinde/foundation";
import { fromPrisma, PgBoss, type Job, type JobResult } from "pg-boss";
import type { Database } from "./database";

/** Names of the pg-boss queues the API owns. */
export const queueNames = {
  mail: "gemeinde-mail",
  failedMail: "gemeinde-mail-failed",
  serviceReminders: "gemeinde-service-reminder",
  swapExpirations: "gemeinde-service-swap-expiration",
  calendarSeries: "gemeinde-calendar-series",
  announcementCleanup: "gemeinde-announcement-cleanup",
  registrationCleanup: "gemeinde-guest-registration-cleanup",
  meetingSeries: "gemeinde-meeting-series",
  imageCleanup: "gemeinde-image-cleanup",
  postPublications: "gemeinde-post-publication",
  postAnnouncements: "gemeinde-post-announcement",
  notificationMails: "gemeinde-notification-mail",
  notificationPushes: "gemeinde-notification-push",
  notificationDigest: "gemeinde-notification-digest",
  followUpReminders: "gemeinde-follow-up-reminder",
  routineRuns: "gemeinde-routine-run",
  routineSweep: "gemeinde-routine-sweep",
  letters: "gemeinde-letters",
  messageCleanup: "gemeinde-message-cleanup",
  newsletterIssues: "gemeinde-newsletter-issue",
  newsletterUpkeep: "gemeinde-newsletter-upkeep",
  metricClosing: "gemeinde-metric-closing",
} as const;
type QueueName = (typeof queueNames)[keyof typeof queueNames];

/** Attempts per job before pg-boss gives up; mails then count as failed. */
export const MAIL_RETRY_LIMIT = 5;

const retried = { retryLimit: MAIL_RETRY_LIMIT, retryBackoff: true } as const;
const workerOptions = {
  pollingIntervalSeconds: 1,
  // Several jobs per fetch; each job settles on its own.
  batchSize: 10,
  burstWhenBatchFull: true,
  perJobResults: true,
} as const;
const shutdownTimeout = 10 * second;
/** Recurring jobs as cron expressions in the parish time zone. */
const schedules = {
  // One minute late, so that the new day has certainly begun.
  [queueNames.announcementCleanup]: "1 0 * * *",
  // Right after midnight, before anybody changes what the last day of a month
  // looked like. Later runs only matter if the server was down.
  [queueNames.metricClosing]: "5 * * * *",
  [queueNames.calendarSeries]: "15 2 * * *",
  [queueNames.registrationCleanup]: "45 2 * * *",
  [queueNames.meetingSeries]: "30 2 * * *",
  [queueNames.imageCleanup]: "0 3 * * *",
  [queueNames.messageCleanup]: "15 3 * * *",
  [queueNames.newsletterUpkeep]: "30 3 * * *",
  [queueNames.routineSweep]: "0 6 * * *",
  // Before the digest, which mentions what the reminders tell.
  [queueNames.followUpReminders]: "30 6 * * *",
  [queueNames.notificationDigest]: "0 7 * * *",
} as const;

/** Queues whose jobs name a single record. */
type RecordQueue = (typeof queueNames)[
  | "swapExpirations"
  | "postPublications"
  | "postAnnouncements"
  | "notificationMails"
  | "notificationPushes"
  | "routineRuns"
  | "letters"
  | "newsletterIssues"];

export type ServiceJobTask = "expire" | "remind";

/** pg-boss lifecycle and the API's job queues. */
export class JobQueue {
  private readonly logger = new Logger(JobQueue.name);
  private boss?: PgBoss;

  constructor(
    private readonly databaseUrl: () => string,
    private readonly db: Database,
    private readonly createBoss = (connectionString: string) =>
      new PgBoss({ connectionString }),
  ) {}

  private get queue() {
    if (!this.boss)
      throw new Error("Die Mail-Warteschlange wurde nicht gestartet.");
    return this.boss;
  }

  async start() {
    const boss = this.createBoss(this.databaseUrl());
    boss.on("error", (error) => {
      this.logger.error({
        message: "Fehler in der Job-Warteschlange.",
        error: error.name,
        stack: error.stack,
      });
    });
    this.boss = boss;
    await boss.start();
    await boss.createQueue(queueNames.failedMail);
    await boss.createQueue(queueNames.mail, {
      ...retried,
      retryDelay: 5,
      deadLetter: queueNames.failedMail,
    });
    await boss.updateQueue(queueNames.mail, {
      deadLetter: queueNames.failedMail,
    });
    await boss.createQueue(queueNames.serviceReminders, {
      ...retried,
      retryDelay: 5,
    });
  }

  async stop() {
    await this.boss?.stop({ graceful: true, timeout: shutdownTimeout });
  }

  /**
   * Handles each job of a batch on its own: a failing job is retried
   * without failing the other jobs of its batch.
   */
  async workEach<Data extends object>(
    name: QueueName,
    handle: (job: Job<Data>) => Promise<void>,
  ) {
    await this.queue.work<Data, unknown, typeof workerOptions>(
      name,
      workerOptions,
      async (jobs) => {
        const results: JobResult[] = [];
        for (const job of jobs)
          results.push(await this.settle(name, job, handle));
        return results;
      },
    );
  }

  private async settle<Data extends object>(
    name: QueueName,
    job: Job<Data>,
    handle: (job: Job<Data>) => Promise<void>,
  ): Promise<JobResult> {
    try {
      await handle(job);
      return { id: job.id, status: "completed" };
    } catch (error) {
      this.logger.warn({
        message: "Job fehlgeschlagen.",
        queue: name,
        id: job.id,
        error: error instanceof Error ? error.message : "Unknown",
      });
      return { id: job.id, status: "failed" };
    }
  }

  /** Sends a job in the current write transaction of the mail owner. */
  async sendInTransaction(
    name: QueueName,
    data: object,
    startAfter?: Date,
  ): Promise<void> {
    await this.db.joinOwnedWrite("mail", async (tx) => {
      await this.queue.send(name, data, { db: fromPrisma(tx), startAfter });
    });
  }

  async serviceReminders(
    handler: (attemptId: string, task: ServiceJobTask) => Promise<void>,
  ) {
    await this.workEach<{ id: string; task: ServiceJobTask }>(
      queueNames.serviceReminders,
      ({ data }) => handler(data.id, data.task),
    );
  }

  /** Works on one record per job. */
  async forEachRecord(
    name: RecordQueue,
    work: (id: string) => Promise<void>,
  ): Promise<void> {
    await this.queue.createQueue(name, retried);
    await this.workEach<{ id: string }>(name, ({ data }) => work(data.id));
  }

  /** Runs the work at the times of `schedules`. */
  async scheduled(name: keyof typeof schedules, work: () => Promise<void>) {
    await this.queue.createQueue(name, retried);
    await this.queue.schedule(name, schedules[name], undefined, {
      tz: parishTimeZone,
    });
    await this.workEach(name, work);
  }
}

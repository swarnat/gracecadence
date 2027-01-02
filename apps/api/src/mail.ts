import {
  BeforeApplicationShutdown,
  Injectable,
  OnApplicationBootstrap,
  OnModuleInit,
} from "@nestjs/common";
import { parishTimeZone } from "@gemeinde/foundation";
import type { Appointment, Venue } from "@prisma/client";
import { AppConfig } from "./config";
import { Database } from "./database";
import { JobQueue, queueNames, type ServiceJobTask } from "./job-queue";
import type { MailKind } from "./mail-kinds";
import {
  MailOutbox,
  type CurrentMessage,
  type MailRecipient,
  type Message,
  type Verdict,
} from "./mail-outbox";
import { MailTransport } from "./mail-transport";
import { guestRegistrationToken, serviceResponseToken } from "./primitives";

export type { Message } from "./mail-outbox";
export type ScheduledAppointment = Appointment & { venue: Venue };

const scheduleFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "full",
  timeStyle: "short",
  timeZone: parishTimeZone,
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

/**
 * Entry point for modules that send mail or schedule jobs. It wires the job
 * queue, the SMTP transport and the outbox and starts them with the app.
 */
@Injectable()
export class Mail
  implements OnModuleInit, OnApplicationBootstrap, BeforeApplicationShutdown
{
  private readonly jobs: JobQueue;
  private readonly transport: MailTransport;
  private readonly outbox: MailOutbox;

  constructor(
    private readonly config: AppConfig,
    db: Database,
  ) {
    this.jobs = new JobQueue(() => config.env.DATABASE_URL, db);
    this.transport = new MailTransport(() => config.env);
    this.outbox = new MailOutbox(
      db,
      this.jobs,
      this.transport,
      () => config.env.APP_SECRET,
    );
  }

  async onModuleInit() {
    this.transport.start();
    await this.jobs.start();
  }

  /**
   * Starts delivery after every module has registered its delivery checks in
   * its own `onModuleInit`, so no queued mail skips a check at startup.
   */
  async onApplicationBootstrap() {
    await this.outbox.start();
  }

  async beforeApplicationShutdown() {
    await this.jobs.stop();
    this.transport.stop();
  }

  registerDeliveryCheck<Field extends string>(
    kind: MailKind<Field>,
    check: (
      parts: Record<Field, string>,
      recipient: MailRecipient,
      now: Date,
    ) => Promise<Verdict>,
  ) {
    this.outbox.registerDeliveryCheck(kind, check);
  }

  registerCurrentMessage(render: CurrentMessage) {
    this.outbox.registerCurrentMessage(render);
  }

  enqueue(key: string, message: Message, attemptId?: string) {
    return this.outbox.enqueue(key, message, attemptId);
  }

  countFailures(since: Date) {
    return this.outbox.countFailures(since);
  }

  cancelWaiting(prefix: string) {
    return this.outbox.cancelWaiting(prefix);
  }

  areWaiting(prefix: string) {
    return this.outbox.areWaiting(prefix);
  }

  deliveries(prefixes: string[]) {
    return this.outbox.deliveries(prefixes);
  }

  failed(key: string) {
    return this.outbox.failed(key);
  }

  reminders(
    handler: (attemptId: string, task: ServiceJobTask) => Promise<void>,
  ) {
    return this.jobs.serviceReminders(handler);
  }

  scheduleReminder(id: string, startAfter: Date, task: ServiceJobTask) {
    return this.jobs.sendInTransaction(
      queueNames.serviceReminders,
      { id, task },
      startAfter,
    );
  }

  swapExpirations(expire: (id: string) => Promise<void>) {
    return this.jobs.forEachRecord(queueNames.swapExpirations, expire);
  }

  scheduleSwap(id: string, expiresAt: Date) {
    return this.jobs.sendInTransaction(
      queueNames.swapExpirations,
      { id },
      expiresAt,
    );
  }

  postPublications(release: (id: string) => Promise<void>) {
    return this.jobs.forEachRecord(queueNames.postPublications, release);
  }

  schedulePost(id: string, publishAt: Date) {
    return this.jobs.sendInTransaction(
      queueNames.postPublications,
      { id },
      publishAt,
    );
  }

  postAnnouncements(announce: (id: string) => Promise<void>) {
    return this.jobs.forEachRecord(queueNames.postAnnouncements, announce);
  }

  queuePostAnnouncement(id: string) {
    return this.jobs.sendInTransaction(queueNames.postAnnouncements, { id });
  }

  notificationMails(send: (id: string) => Promise<void>) {
    return this.jobs.forEachRecord(queueNames.notificationMails, send);
  }

  queueNotificationMail(id: string) {
    return this.jobs.sendInTransaction(queueNames.notificationMails, { id });
  }

  notificationPushes(send: (id: string) => Promise<void>) {
    return this.jobs.forEachRecord(queueNames.notificationPushes, send);
  }

  queueNotificationPush(id: string) {
    return this.jobs.sendInTransaction(queueNames.notificationPushes, { id });
  }

  dailyNotificationDigest(send: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.notificationDigest, send);
  }

  dailyFollowUpReminders(remind: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.followUpReminders, remind);
  }

  /** Carries out runs of routines; `sweep` queues what is due every day. */
  async routineRuns(
    run: (id: string) => Promise<void>,
    sweep: () => Promise<void>,
  ) {
    await this.jobs.forEachRecord(queueNames.routineRuns, run);
    await this.jobs.scheduled(queueNames.routineSweep, sweep);
  }

  queueRoutineRun(id: string) {
    return this.jobs.sendInTransaction(queueNames.routineRuns, { id });
  }

  letters(write: (messageId: string) => Promise<void>) {
    return this.jobs.forEachRecord(queueNames.letters, write);
  }

  queueLetters(messageId: string) {
    return this.jobs.sendInTransaction(queueNames.letters, { id: messageId });
  }

  dailyMessageCleanup(clean: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.messageCleanup, clean);
  }

  newsletterIssues(deliver: (issueId: string) => Promise<void>) {
    return this.jobs.forEachRecord(queueNames.newsletterIssues, deliver);
  }

  queueNewsletterIssue(issueId: string, startAfter?: Date) {
    return this.jobs.sendInTransaction(
      queueNames.newsletterIssues,
      { id: issueId },
      startAfter,
    );
  }

  dailyNewsletterUpkeep(work: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.newsletterUpkeep, work);
  }

  metricClosing(close: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.metricClosing, close);
  }

  dailySeries(extend: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.calendarSeries, extend);
  }

  dailyMeetingSeries(extend: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.meetingSeries, extend);
  }

  dailyAnnouncementCleanup(clean: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.announcementCleanup, clean);
  }

  dailyImageCleanup(clean: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.imageCleanup, clean);
  }

  dailyRegistrationCleanup(clean: () => Promise<void>) {
    return this.jobs.scheduled(queueNames.registrationCleanup, clean);
  }

  /** Address of a page of the web app. */
  page(path: string) {
    return new URL(path, this.config.env.APP_URL).href;
  }

  link(path: string, token: string) {
    return this.page(path + "#token=" + encodeURIComponent(token));
  }

  serviceLink(id: string) {
    return this.link(
      "/dienst-antwort",
      serviceResponseToken(this.config.env.APP_SECRET, id),
    );
  }

  guestToken(requestId: string) {
    return guestRegistrationToken(this.config.env.APP_SECRET, requestId);
  }

  guestLink(requestId: string) {
    return this.link("/anmeldung-ohne-konto", this.guestToken(requestId));
  }
}

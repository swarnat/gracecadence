import { Logger } from "@nestjs/common";
import { second } from "@gemeinde/foundation";
import nodemailer from "nodemailer";
import type { AppConfig } from "./config";

type Environment = AppConfig["env"];

const localRelays = ["localhost", "127.0.0.1", "::1"];
const smtpTimeouts = { connection: 8 * second, socket: 15 * second } as const;

/** What a mail says when it goes out. */
export type MailContents = {
  subject: string;
  text: string;
  html?: string;
  /** Shown in the HTML as "cid:" and the id. */
  images?: { id: string; content: Uint8Array }[];
  /** Ends a subscription with a single request (RFC 8058). */
  unsubscribeUrl?: string;
};
type OutgoingMail = MailContents & { id: string; to: string };

/** Technical SMTP fields only: SMTP responses may contain addresses. */
function smtpErrorDetails(error: unknown) {
  if (!error || typeof error !== "object") return {};
  return {
    code: "code" in error ? error.code : undefined,
    responseCode: "responseCode" in error ? error.responseCode : undefined,
  };
}

/** Sends mails over SMTP. */
export class MailTransport {
  private readonly logger = new Logger(MailTransport.name);
  private transport?: ReturnType<typeof nodemailer.createTransport>;

  constructor(private readonly env: () => Environment) {}

  start() {
    const env = this.env();
    const secure = env.SMTP_SECURE === "true";
    const localRelay = localRelays.includes(env.SMTP_HOST);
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
      connectionTimeout: smtpTimeouts.connection,
      socketTimeout: smtpTimeouts.socket,
    });
  }

  stop() {
    this.transport?.close();
  }

  async send(mail: OutgoingMail) {
    if (!this.transport)
      throw new Error("Der Mail-Transport wurde nicht gestartet.");
    const env = this.env();
    try {
      await this.transport.sendMail({
        to: mail.to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        attachments: mail.images?.map(({ id, content }) => ({
          cid: id,
          filename: id + ".jpg",
          contentType: "image/jpeg",
          content: Buffer.from(content),
        })),
        headers: mail.unsubscribeUrl
          ? {
              "List-Unsubscribe": `<${mail.unsubscribeUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            }
          : undefined,
        from: env.MAIL_FROM,
        messageId: "<" + mail.id + "@" + new URL(env.APP_URL).hostname + ">",
      });
    } catch (error) {
      this.logger.warn({
        message: "SMTP-Zustellung fehlgeschlagen.",
        id: mail.id,
        ...smtpErrorDetails(error),
      });
      throw new Error("SMTP-Zustellung fehlgeschlagen.");
    }
  }
}

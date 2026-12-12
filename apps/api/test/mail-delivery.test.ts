import { describe, expect, it } from "vitest";
import { mailText, matchingMail } from "./mailbox";
import { apiTest } from "./support/api";

const { env, office, person } = apiTest();

describe("Mailzustellung", () => {
  it("verwirft eine überholte Einladung vor einer SMTP-Wiederholung", async () => {
    const recipient = await person("EinladungAdresse");
    const profile = "/api/people/" + recipient.id;
    const refusedBefore = await env.smtp.refused();
    await env.smtp.block(true);
    try {
      await office.add(profile + "/invitation", {});
      await expect
        .poll(() => env.smtp.refused(), { timeout: 5000 })
        .toBeGreaterThan(refusedBefore);
      await office.json(profile, "PATCH", {
        email: "einladung-neu@example.test",
      });
    } finally {
      await env.smtp.block(false);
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
    const refusedBefore = await env.smtp.refused();
    await env.smtp.block(true);
    try {
      await office.add("/api/mail/messages", {
        personIds: [recipient.id],
        subject: "SMTP Retry Test",
        text: "Nach dem Verbindungsabbruch zugestellt",
      });
      await expect
        .poll(() => env.smtp.refused(), { timeout: 5000 })
        .toBeGreaterThan(refusedBefore);
      expect(
        await matchingMail(
          env.mailUrl,
          "wiederholung@example.test",
          "SMTP Retry Test",
        ),
      ).toHaveLength(0);
    } finally {
      await env.smtp.block(false);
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
});

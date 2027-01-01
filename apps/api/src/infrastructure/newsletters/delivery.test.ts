import { describe, expect, it, vi } from "vitest";
import { createNewsletterMails } from "./delivery";

const issueId = "issue";
const recipientId = "person";
const to = "office@example.test";

/** The address is null once the person is archived or deleted. */
function mails(email: string | null) {
  const tx = {
    person: { findFirst: vi.fn(() => Promise.resolve(email && { email })) },
    newsletterIssue: {
      findUnique: () =>
        Promise.resolve({
          subject: "[Draft]",
          text: { type: "doc", content: [{ type: "paragraph" }] },
          newsletterId: "newsletter",
          newsletter: { name: "News" },
        }),
    },
  };
  type Deps = Parameters<typeof createNewsletterMails>;
  const db = {
    readOwned: (_: string, work: (reader: typeof tx) => unknown) => work(tx),
  };
  return createNewsletterMails(
    db as unknown as Deps[0],
    {} as unknown as Deps[1],
  );
}

describe("the test of an issue", () => {
  it("goes to the address of whoever asked for it", async () => {
    expect(
      await mails(to).test({ issueId }, { to, recipientId }),
    ).toMatchObject({ images: [] });
  });
  it("stays back once the address is no longer theirs", async () => {
    for (const email of ["new@example.test", null])
      expect(await mails(email).test({ issueId }, { to, recipientId })).toBe(
        false,
      );
    expect(await mails(to).test({ issueId }, { to })).toBe(false);
  });
});

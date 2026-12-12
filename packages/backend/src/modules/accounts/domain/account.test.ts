import { describe, expect, it } from "vitest";
import {
  activeLink,
  invitationOutdated,
  type Account,
  type AccountLink,
} from "./account.js";

const now = new Date("2027-01-01T12:00:00Z");
const link: AccountLink = {
  id: "link",
  kind: "INVITATION",
  personId: "person",
  email: "anna@example.org",
  issuedByAccessManager: false,
  createdAt: now,
  expiresAt: new Date("2027-01-02T12:00:00Z"),
  usedAt: null,
  revokedAt: null,
};
const account: Account = {
  id: "account",
  personId: "person",
  email: "anna@example.org",
  passwordHash: "hash",
  verifiedForAccess: false,
  archivedAt: null,
  totpSecret: null,
  totpPending: null,
  totpStep: null,
};

describe("account links", () => {
  it("accepts only unused, unrevoked and unexpired links", () => {
    expect(activeLink(link, now)).toBe(true);
    expect(activeLink({ ...link, usedAt: now }, now)).toBe(false);
    expect(activeLink({ ...link, revokedAt: now }, now)).toBe(false);
    expect(activeLink(link, link.expiresAt)).toBe(false);
  });

  it("keeps an invitation for the same address without an account", () => {
    const person = { email: link.email, account: null };
    expect(invitationOutdated(link, person)).toBe(false);
    expect(
      invitationOutdated(link, { ...person, email: "neu@example.org" }),
    ).toBe(true);
  });

  it("lets only access managers verify an existing unverified account", () => {
    const person = { email: link.email, account };
    expect(invitationOutdated(link, person)).toBe(true);
    const managed = { ...link, issuedByAccessManager: true };
    expect(invitationOutdated(managed, person)).toBe(false);
    expect(
      invitationOutdated(managed, {
        ...person,
        account: { ...account, verifiedForAccess: true },
      }),
    ).toBe(true);
    expect(
      invitationOutdated(managed, {
        ...person,
        account: { ...account, archivedAt: now },
      }),
    ).toBe(true);
  });
});

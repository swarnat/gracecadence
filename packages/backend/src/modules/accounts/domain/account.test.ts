import { describe, expect, it } from "vitest";
import {
  activeLink,
  activeSession,
  invitationOutdated,
  needsSecondFactor,
  sessionIdle,
  usesFormerAddress,
  wideNetwork,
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

describe("sessions", () => {
  const person = {
    id: "person",
    firstName: "Anna",
    lastName: "Test",
    email: account.email,
    archivedAt: null,
  };
  const session = {
    id: "session",
    revokedAt: null,
    expiresAt: new Date("2027-01-10T12:00:00Z"),
    lastUsedAt: now,
    account: { ...account, person },
  };
  const after = (ms: number) => new Date(+now + ms);

  it("end when nobody used them for a while", () => {
    expect(activeSession(session, after(sessionIdle - 1))).toBe(true);
    expect(activeSession(session, after(sessionIdle))).toBe(false);
  });

  it("end at their full age even in use", () => {
    const lastUsedAt = session.expiresAt;
    expect(activeSession({ ...session, lastUsedAt }, lastUsedAt)).toBe(false);
  });
});

describe("second factor", () => {
  it("is required to manage access and optional otherwise", () => {
    const needed = (permission: string, level: number) =>
      needsSecondFactor([{ permission, level }], 5);
    expect(needed("access.manage", 5)).toBe(true);
    // Below its level, the right does not let anyone manage access.
    expect(needed("access.manage", 4)).toBe(false);
    expect(needed("person.edit", 5)).toBe(false);
    expect(needsSecondFactor([], 5)).toBe(false);
  });
});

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

  it("lets only access managers renew an existing account", () => {
    const person = { email: link.email, account };
    expect(invitationOutdated(link, person)).toBe(true);
    const managed = { ...link, issuedByAccessManager: true };
    expect(invitationOutdated(managed, person)).toBe(false);
    expect(
      invitationOutdated(managed, {
        ...person,
        account: { ...account, verifiedForAccess: true },
      }),
    ).toBe(false);
    expect(
      invitationOutdated(managed, {
        ...person,
        account: { ...account, archivedAt: now },
      }),
    ).toBe(true);
  });
});

it("notices that the address of the person changed", () => {
  const person = {
    id: "person",
    firstName: "Anna",
    lastName: "Test",
    email: account.email,
    archivedAt: null,
  };
  expect(usesFormerAddress({ ...account, person })).toBe(false);
  for (const email of ["neu@example.org", null])
    expect(
      usesFormerAddress({ ...account, person: { ...person, email } }),
    ).toBe(true);
});

it("derives the /48 network of IPv6 clients only", () => {
  expect(wideNetwork("2001:db8:1:2::/64")).toBe("2001:db8:1::/48");
  expect(wideNetwork("2001:db8:1:3::/64")).toBe("2001:db8:1::/48");
  expect(wideNetwork("192.0.2.1")).toBeNull();
});

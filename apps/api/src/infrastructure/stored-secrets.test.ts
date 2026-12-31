import { describe, expect, it } from "vitest";
import { createCipheriv, randomBytes } from "node:crypto";
import { openStored, renewLinks, unreadableSecrets } from "./stored-secrets";
import { seal } from "../primitives";

const current = "a".repeat(64);
const previous = "b".repeat(64);

/** Encrypts the way earlier versions did: with the secret itself. */
function sealLegacy(secret: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(secret, "hex"), iv);
  return Buffer.concat([
    iv,
    cipher.update(value),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}

describe("moving stored data to the current secret", () => {
  const secrets = { APP_SECRET: current, APP_SECRET_PREVIOUS: previous };

  it("leaves values of the current secret alone", () => {
    expect(openStored(secrets, seal(current, "x"))).toEqual({
      text: "x",
      stale: false,
    });
  });
  it.each([
    ["the current secret in the old format", sealLegacy(current, "x")],
    ["the previous secret", seal(previous, "x")],
    ["the previous secret in the old format", sealLegacy(previous, "x")],
  ])("renews values of %s", (_name, value) => {
    expect(openStored(secrets, value)).toEqual({ text: "x", stale: true });
  });
  it("refuses values of an unknown secret", () => {
    const value = seal(previous, "x");
    expect(() =>
      openStored(
        { APP_SECRET: current, APP_SECRET_PREVIOUS: undefined },
        value,
      ),
    ).toThrow(unreadableSecrets);
  });
  it("replaces only known links in waiting mails", () => {
    const tokens = new Map([["old-1", "new-1"]]);
    expect(renewLinks("a/x#token=old-1\nb/y#token=other", tokens)).toBe(
      "a/x#token=new-1\nb/y#token=other",
    );
  });
});

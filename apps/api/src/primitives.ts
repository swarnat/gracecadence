import { personFields } from "@gemeinde/contracts/people";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import type { Person, Prisma } from "@prisma/client";
import { hours, parishDay } from "@gemeinde/foundation";

export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
/**
 * Finds an address in any spelling. The database compares with a pattern, so
 * its wildcards are escaped; "a_b" must not find "a.b".
 */
export const sameEmail = (email: string) =>
  ({
    equals: email.replaceAll(/[\\_%]/gu, String.raw`\$&`),
    mode: "insensitive",
  }) as const;
export const newToken = () => randomBytes(32).toString("base64url");
const derivedToken = (purpose: string) => (key: string, id: string) =>
  createHmac("sha256", Buffer.from(key, "hex"))
    .update(purpose + ":" + id)
    .digest("base64url");
export const serviceResponseToken = derivedToken("service-response");
export const guestRegistrationToken = derivedToken("guest-registration");
export const swapOfferToken = derivedToken("service-swap");
export { hours } from "@gemeinde/foundation";
export const dateObject = (value: string) => new Date(value + "T00:00:00.000Z");
export const dateLabel = (value: Date) => value.toISOString().slice(0, 10);
export const instantLabel = (value: Date | null) =>
  value?.toISOString() ?? null;

export const dayOf = (value = new Date()) => parishDay(value);
export function berlinDayEnd(day: string) {
  const standardTime = new Date(day + "T22:59:59.999Z");
  return dayOf(standardTime) === day
    ? standardTime
    : new Date(+standardTime - hours(1));
}

export function activeMemberships(day = dayOf()): Prisma.MembershipWhereInput {
  const date = dateObject(day);
  return {
    archivedAt: null,
    state: "ACTIVE",
    validFrom: { lte: date },
    OR: [{ validTo: null }, { validTo: { gt: date } }],
  };
}

/** The memberships that make the person part of groups today. */
export const ownMemberships = (
  personId: string,
): Prisma.MembershipWhereInput => ({ ...activeMemberships(), personId });

export function personLabel(
  person: Pick<Person, "id" | "firstName" | "lastName">,
) {
  const { id, firstName, lastName } = person;
  return { id, firstName, lastName };
}

export function filterPerson(person: Person, level: number) {
  return {
    ...personLabel(person),
    archivedAt: person.archivedAt,
    ...Object.fromEntries(
      Object.entries(personFields).flatMap(([field, classification]) => {
        if (classification > level) return [];
        const value = person[field as keyof typeof personFields];
        return [[field, value instanceof Date ? dateLabel(value) : value]];
      }),
    ),
  };
}

/** Encryption uses a key of its own, separate from the one of the links. */
const sealingKey = (secret: string) =>
  Buffer.from(
    hkdfSync("sha256", Buffer.from(secret, "hex"), "", "gemeinde:seal", 32),
  );

export function seal(secret: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", sealingKey(secret), iv);
  return Buffer.concat([
    iv,
    cipher.update(value),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}

function open(key: Buffer, value: string) {
  const bytes = Buffer.from(value, "base64url");
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([
    cipher.update(bytes.subarray(12, -16)),
    cipher.final(),
  ]).toString();
}

export const unseal = (secret: string, value: string) =>
  open(sealingKey(secret), value);

/** Opens values of versions that encrypted with the secret itself. */
export const unsealLegacy = (secret: string, value: string) =>
  open(Buffer.from(secret, "hex"), value);

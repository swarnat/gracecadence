import { personFields } from "@gemeinde/contracts/people";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
} from "node:crypto";
import type { Person, Prisma } from "@prisma/client";
import { hours, parishDay } from "@gemeinde/foundation";

export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
const derivedToken = (purpose: string) => (key: string, id: string) =>
  createHmac("sha256", Buffer.from(key, "hex"))
    .update(purpose + ":" + id)
    .digest("base64url");
export const serviceResponseToken = derivedToken("service-response");
export const guestRegistrationToken = derivedToken("guest-registration");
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

export function seal(key: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
  return Buffer.concat([
    iv,
    cipher.update(value),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString("base64url");
}

export function unseal(key: string, value: string) {
  const bytes = Buffer.from(value, "base64url");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    Buffer.from(key, "hex"),
    bytes.subarray(0, 12),
  );
  cipher.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([
    cipher.update(bytes.subarray(12, -16)),
    cipher.final(),
  ]).toString();
}

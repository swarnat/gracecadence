import {
  offerDay,
  registrationsExportCsvQuery,
  registrationsListQuery,
  takenPlaces,
  type OfferField,
  type OfferRegistration,
  type OfferRegistrations,
  type RegistrationsExportCsvQuery,
  type RegistrationsListQuery,
  type RegistrationState,
} from "@gemeinde/contracts/registrations";
import {
  assertWritable,
  csvText,
  parseInput,
  requireAllowed,
  requireFound,
  type FormValues,
} from "@gemeinde/foundation";
import { activeMembers, freePlaces } from "../domain/occupancy.js";
import type { MemberReads, PlacedOffer } from "./assign-places.js";
import { mayRead, read, target, type RegistrationActor } from "./offers.js";

export interface OfferRegistrationReads extends MemberReads {
  loadOffer(
    id: string,
  ): Promise<(PlacedOffer & { group: { campusId: string | null } }) | null>;
  /** The fields of an offer in their order, also archived ones. */
  loadFields(offerId: string): Promise<OfferField[]>;
  /** All registrations in the order in which places are given away. */
  listForOffer(offerId: string): Promise<Omit<OfferRegistration, "left">[]>;
}
type Port = OfferRegistrationReads & { today(): string };

async function visibleRegistrations(
  actor: RegistrationActor,
  offerId: string,
  port: Port,
): Promise<OfferRegistrations> {
  const offer = requireFound(await port.loadOffer(offerId));
  requireAllowed(mayRead(actor, offer.group));
  const [members, fields, registrations] = await Promise.all([
    port.loadMembers(offer.group.id, offerDay(offer, port.today())),
    port.loadFields(offerId),
    port.listForOffer(offerId),
  ]);
  const visible = fields.filter(
    ({ id, archived, level }) =>
      actor.allows(read, target(offer.group), level) &&
      (!archived || registrations.some(({ values }) => id in values)),
  );
  const present = activeMembers(members);
  const presentIds = new Set(present.map(({ personId }) => personId));
  return {
    fields: visible,
    freePlaces: freePlaces(offer.capacity, takenPlaces(present, offer)),
    registrations: registrations.map(({ values, ...registration }) => ({
      ...registration,
      left:
        registration.state === "CONFIRMED" &&
        !presentIds.has(registration.person.id),
      values: Object.fromEntries(
        visible.flatMap(({ id }) => {
          const value = values[id];
          return value === undefined ? [] : [[id, value]];
        }),
      ),
    })),
  };
}

export function listRegistrations(
  actor: RegistrationActor,
  query: RegistrationsListQuery,
  port: Port,
) {
  const { offerId } = parseInput(registrationsListQuery, query);
  return visibleRegistrations(actor, offerId, port);
}

const stateLabels: Record<RegistrationState, string> = {
  REQUESTED: "Wartet auf Freigabe",
  WAITLISTED: "Warteliste",
  CONFIRMED: "Bestätigt",
  REJECTED: "Abgelehnt",
  CANCELLED: "Zurückgezogen",
};

function cell(value: FormValues[string] | undefined) {
  if (value === undefined) return "";
  if (typeof value === "boolean") return value ? "Ja" : "Nein";
  // German spreadsheets read a point as part of a date.
  if (typeof value === "number") return String(value).replace(".", ",");
  return value;
}

export async function exportRegistrationsCsv(
  actor: RegistrationActor,
  query: RegistrationsExportCsvQuery,
  port: Port & {
    /** The parish day of an instant as `YYYY-MM-DD`. */
    dayOf(instant: string): string;
    /** Records in the audit log what the actor took along. */
    logExport(
      offerId: string,
      details: { records: number; fields: string[] },
    ): Promise<void>;
  },
) {
  // The log would name the simulated person.
  assertWritable(actor);
  const { offerId } = parseInput(registrationsExportCsvQuery, query);
  const { fields, registrations } = await visibleRegistrations(
    actor,
    offerId,
    port,
  );
  await port.logExport(offerId, {
    records: registrations.length,
    fields: fields.map(({ label }) => label),
  });
  return csvText([
    [
      "Vorname",
      "Nachname",
      "Rolle",
      "Stand",
      "Angemeldet am",
      "Angemeldet von",
      ...fields.map(({ label }) => label),
    ],
    ...registrations.map(
      ({ person, role, state, left, submittedAt, submittedBy, values }) => [
        person.firstName,
        person.lastName,
        role.name,
        left ? "Ausgetreten" : stateLabels[state],
        port.dayOf(submittedAt),
        `${submittedBy.firstName} ${submittedBy.lastName}`,
        ...fields.map(({ id }) => cell(values[id])),
      ],
    ),
  ]);
}

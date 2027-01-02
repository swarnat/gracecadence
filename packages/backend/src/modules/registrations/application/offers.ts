import type { GroupInput, GroupTypeInput } from "@gemeinde/contracts/groups";
import {
  offersCreateCommand,
  offersListQuery,
  offersPublishCommand,
  offersRecordAttendanceCommand,
  offersUpdateCommand,
  offerTypesListQuery,
  type Offer,
  type OfferGroup,
  type OfferInput,
  type OffersCreateCommand,
  type OffersListQuery,
  type OffersPublishCommand,
  type OffersRecordAttendanceCommand,
  type OffersUpdateCommand,
  type OfferType,
  type OfferTypesListQuery,
} from "@gemeinde/contracts/registrations";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  requirePermission,
  UseCaseError,
  type Principal,
} from "@gemeinde/foundation";
import { assertOfferTerms } from "../domain/offer.js";

export const manage = "registration.manage";
export const read = "registration.read";
const publish = "registration.publish";
export type RegistrationActor = Principal<
  typeof manage | typeof read | typeof publish,
  { groupIds: string[]; campusId: string | null }
>;
type ScopedGroup = { id: string; campusId: string | null };
export type OfferableGroup = ScopedGroup & {
  state: GroupInput["state"];
  purpose: GroupTypeInput["purpose"];
  roleIds: string[];
  offer: { id: string; revision: number; startsOn: string } | null;
};

export interface OfferTransaction {
  loadGroup(id: string): Promise<OfferableGroup | null>;
  loadGroupOfOffer(offerId: string): Promise<OfferableGroup | null>;
  create(groupId: string, input: OfferInput): Promise<Offer>;
  update(id: string, input: OfferInput): Promise<Offer>;
  setPublished(id: string, published: boolean): Promise<Offer>;
  recordAttendance(id: string, attended: number | null): Promise<Offer>;
  /** Gives free places in the group to waiting registrations. */
  assignPlaces(groupId: string): Promise<void>;
}
interface OfferWrites {
  inTransaction<T>(work: (tx: OfferTransaction) => Promise<T>): Promise<T>;
}
export interface OfferReads {
  /** Groups for registrations that are not archived, by name; one with an id. */
  listGroups(
    id?: string,
  ): Promise<
    (Omit<OfferGroup, "canRead" | "canManage" | "canPublish"> & ScopedGroup)[]
  >;
  /** Group types with the purpose OFFER, by name. */
  listTypes(): Promise<OfferType[]>;
}

export const target = ({ id, campusId }: ScopedGroup) => ({
  groupIds: [id],
  campusId,
});

/** Whether the actor may see the offer and who registered. */
export const mayRead = (actor: RegistrationActor, group: ScopedGroup) =>
  actor.allows(read, target(group)) || actor.allows(manage, target(group));

/** Raises an error unless the actor may set up registrations for the group. */
export function assertOfferable(
  actor: RegistrationActor,
  group: OfferableGroup,
) {
  requirePermission(actor, manage, target(group));
  if (group.purpose !== "OFFER")
    throw UseCaseError.invalid(
      "Anmeldungen gibt es nur für Gruppen der Kategorie Angebot.",
    );
  if (group.state === "ARCHIVED")
    throw UseCaseError.invalid("Die Gruppe ist archiviert.");
}

export async function createOffer(
  actor: RegistrationActor,
  command: OffersCreateCommand,
  port: OfferWrites,
) {
  assertWritable(actor);
  const { groupId, ...input } = parseInput(offersCreateCommand, command).input;
  return port.inTransaction(async (tx) => {
    const group = requireFound(await tx.loadGroup(groupId));
    assertOfferable(actor, group);
    assertOfferTerms(input, group.roleIds);
    if (group.offer)
      throw UseCaseError.conflict(
        "Für diese Gruppe ist die Anmeldung bereits eingerichtet.",
      );
    return tx.create(groupId, input);
  });
}

export async function updateOffer(
  actor: RegistrationActor,
  command: OffersUpdateCommand,
  port: OfferWrites,
) {
  assertWritable(actor);
  const { offerId, input } = parseInput(offersUpdateCommand, command);
  const { revision, ...terms } = input;
  return port.inTransaction(async (tx) => {
    const group = requireFound(await tx.loadGroupOfOffer(offerId));
    assertOfferable(actor, group);
    assertOfferTerms(terms, group.roleIds);
    assertRevision(requireFound(group.offer).revision, revision);
    const offer = await tx.update(offerId, terms);
    await tx.assignPlaces(group.id);
    return offer;
  });
}

export async function publishOffer(
  actor: RegistrationActor,
  command: OffersPublishCommand,
  port: OfferWrites,
) {
  assertWritable(actor);
  const { offerId, published } = parseInput(offersPublishCommand, command);
  return port.inTransaction(async (tx) => {
    const group = requireFound(await tx.loadGroupOfOffer(offerId));
    requirePermission(actor, publish, target(group));
    if (published && group.state !== "ACTIVE")
      throw UseCaseError.invalid(
        "Veröffentlichen kannst du nur Angebote aktiver Gruppen.",
      );
    return tx.setPublished(offerId, published);
  });
}

export async function recordAttendance(
  actor: RegistrationActor,
  command: OffersRecordAttendanceCommand,
  port: OfferWrites & { today(): string },
) {
  assertWritable(actor);
  const { offerId, input } = parseInput(offersRecordAttendanceCommand, command);
  return port.inTransaction(async (tx) => {
    const group = requireFound(await tx.loadGroupOfOffer(offerId));
    requirePermission(actor, manage, target(group));
    const { revision, startsOn } = requireFound(group.offer);
    assertRevision(revision, input.revision);
    if (port.today() < startsOn)
      throw UseCaseError.invalid(
        "Die Zahl der Teilnehmenden trägst du ab dem ersten Tag ein.",
      );
    return tx.recordAttendance(offerId, input.attended);
  });
}

export async function listOffers(
  actor: RegistrationActor,
  query: OffersListQuery,
  port: Pick<OfferReads, "listGroups">,
): Promise<OfferGroup[]> {
  const { groupId } = parseInput(offersListQuery, query);
  return (await port.listGroups(groupId))
    .map(({ campusId, ...group }) => {
      const scope = { id: group.id, campusId };
      return {
        ...group,
        canRead: mayRead(actor, scope),
        canManage: actor.allows(manage, target(scope)),
        canPublish: actor.allows(publish, target(scope)),
      };
    })
    .filter(({ canRead, canPublish }) => canRead || canPublish);
}

/** Types have no scope, so holding the right in any scope is enough. */
export async function listOfferTypes(
  actor: { managesAnyOffers: boolean },
  query: OfferTypesListQuery,
  port: Pick<OfferReads, "listTypes">,
) {
  requireAllowed(actor.managesAnyOffers);
  parseInput(offerTypesListQuery, query);
  return port.listTypes();
}

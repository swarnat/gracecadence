import {
  offerFieldsListQuery,
  offerFieldsReplaceCommand,
  type OfferField,
  type OfferFields,
  type OfferFieldsListQuery,
  type OfferFieldsReplaceCommand,
} from "@gemeinde/contracts/registrations";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  requirePermission,
  updateFields,
} from "@gemeinde/foundation";
import {
  assertOfferable,
  manage,
  target,
  type OfferableGroup,
  type RegistrationActor,
} from "./offers.js";

export interface OfferFieldReads {
  loadGroupOfOffer(offerId: string): Promise<OfferableGroup | null>;
  /** The fields of an offer in their order, also archived ones. */
  loadFields(offerId: string): Promise<OfferField[]>;
}
export interface OfferFieldTransaction extends OfferFieldReads {
  /** Stores the fields in their order and raises the revision of the offer. */
  saveFields(offerId: string, fields: OfferField[]): Promise<OfferFields>;
}

export async function listOfferFields(
  actor: RegistrationActor,
  query: OfferFieldsListQuery,
  port: OfferFieldReads,
): Promise<OfferFields> {
  const { offerId } = parseInput(offerFieldsListQuery, query);
  const group = requireFound(await port.loadGroupOfOffer(offerId));
  requirePermission(actor, manage, target(group));
  return {
    revision: requireFound(group.offer).revision,
    fields: await port.loadFields(offerId),
  };
}

export async function replaceOfferFields(
  actor: RegistrationActor,
  command: OfferFieldsReplaceCommand,
  port: {
    inTransaction<T>(
      work: (tx: OfferFieldTransaction) => Promise<T>,
    ): Promise<T>;
  },
) {
  assertWritable(actor);
  const { offerId, input } = parseInput(offerFieldsReplaceCommand, command);
  return port.inTransaction(async (tx) => {
    const group = requireFound(await tx.loadGroupOfOffer(offerId));
    assertOfferable(actor, group);
    assertRevision(requireFound(group.offer).revision, input.revision);
    const previous = await tx.loadFields(offerId);
    const fields = updateFields(input.fields, previous);
    // Lowering a level shows given answers to more people. Only somebody who
    // reaches that level may decide this.
    const levels = new Map(fields.map(({ id, level }) => [id, level]));
    for (const { id, label, level } of previous)
      if ((levels.get(id) ?? level) < level)
        requireAllowed(
          actor.allows(manage, target(group), level),
          `Dein Recht reicht nicht aus, um die Sicherheitsstufe von „${label}“ zu senken.`,
        );
    return tx.saveFields(offerId, fields);
  });
}

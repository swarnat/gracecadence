import { UseCaseError } from "@gemeinde/foundation";

type OfferTerms = {
  startsOn: string;
  endsOn: string;
  deadline: string;
  occupyingRoleIds: readonly string[];
  minAge: number | null;
  maxAge: number | null;
};

/** Raises `invalid` unless the terms fit together and to the group's roles. */
export function assertOfferTerms(
  terms: OfferTerms,
  groupRoleIds: readonly string[],
) {
  // ISO calendar days sort like the days they name.
  if (terms.endsOn < terms.startsOn)
    throw UseCaseError.invalid("Das Ende darf nicht vor dem Beginn liegen.");
  if (terms.deadline > terms.endsOn)
    throw UseCaseError.invalid(
      "Die Anmeldefrist darf nicht nach dem Ende des Angebots liegen.",
    );
  if (
    terms.minAge !== null &&
    terms.maxAge !== null &&
    terms.minAge > terms.maxAge
  )
    throw UseCaseError.invalid(
      "Das Mindestalter darf nicht über dem Höchstalter liegen.",
    );
  if (!terms.occupyingRoleIds.every((id) => groupRoleIds.includes(id)))
    throw UseCaseError.invalid(
      "Wähle nur Rollen aus dem Gruppentyp dieser Gruppe.",
    );
}

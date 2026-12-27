import type {
  AssignPlacesCommand,
  TransferRegistrationsCommand,
} from "@gemeinde/contracts/registrations";

export const REGISTRATION_TRANSFERS = Symbol("registration transfers");
/** Moves registrations when people are merged. */
export type RegistrationTransfers = (
  command: TransferRegistrationsCommand,
) => Promise<void>;

export const PLACE_ASSIGNMENT = Symbol("place assignment");
/** Gives free places to waiting registrations in the caller's transaction. */
export type PlaceAssignment = (
  changed: AssignPlacesCommand["changed"],
) => Promise<void>;

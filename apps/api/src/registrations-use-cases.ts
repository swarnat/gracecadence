import type { TransferRegistrationsCommand } from "@gemeinde/contracts/registrations";

export const REGISTRATION_TRANSFERS = Symbol("registration transfers");
/** Moves registrations when people are merged. */
export type RegistrationTransfers = (
  command: TransferRegistrationsCommand,
) => Promise<void>;

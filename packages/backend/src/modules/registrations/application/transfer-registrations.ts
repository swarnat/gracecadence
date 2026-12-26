import {
  transferRegistrationsCommand,
  type RegistrationState,
  type TransferRegistrationsCommand,
} from "@gemeinde/contracts/registrations";
import { parseInput } from "@gemeinde/foundation";

type PersonRegistration = {
  id: string;
  offerId: string;
  personId: string;
  state: RegistrationState;
};
interface TransferRegistrationsTransaction {
  loadRegistrations(personIds: string[]): Promise<PersonRegistration[]>;
  moveRegistration(id: string, toPersonId: string): Promise<void>;
  cancel(id: string): Promise<void>;
  /** Moves the submissions the person sent for others or themselves. */
  moveSubmissions(fromPersonId: string, toPersonId: string): Promise<void>;
}

/** The state that wins if both people registered for the same offer. */
const precedence: readonly RegistrationState[] = [
  "CONFIRMED",
  "REQUESTED",
  "WAITLISTED",
];

export async function transferRegistrations(
  command: TransferRegistrationsCommand,
  tx: TransferRegistrationsTransaction,
) {
  const { fromPersonId, toPersonId } = parseInput(
    transferRegistrationsCommand,
    command,
  );
  const all = await tx.loadRegistrations([fromPersonId, toPersonId]);
  const rank = ({ state, personId }: PersonRegistration) =>
    precedence.indexOf(state) * 2 + (personId === toPersonId ? 0 : 1);
  const current = all
    .filter(({ state }) => precedence.includes(state))
    .sort((a, b) => rank(a) - rank(b));
  const kept = new Set<string>();
  for (const { id, offerId } of current) {
    if (kept.has(offerId)) await tx.cancel(id);
    kept.add(offerId);
  }
  for (const { id, personId } of all)
    if (personId === fromPersonId) await tx.moveRegistration(id, toPersonId);
  await tx.moveSubmissions(fromPersonId, toPersonId);
}

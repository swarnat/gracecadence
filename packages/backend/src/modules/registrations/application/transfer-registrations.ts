import {
  transferRegistrationsCommand,
  type RegistrationState,
  type TransferRegistrationsCommand,
} from "@gemeinde/contracts/registrations";
import { parseInput } from "@gemeinde/foundation";

type PersonRegistration = {
  id: string;
  bundleId: string;
  offerId: string;
  personId: string;
  state: RegistrationState;
};
interface TransferRegistrationsTransaction {
  loadRegistrations(personIds: string[]): Promise<PersonRegistration[]>;
  moveRegistration(id: string, toPersonId: string): Promise<void>;
  saveState(id: string, state: RegistrationState): Promise<void>;
  /** Moves the submissions the person sent for others or themselves. */
  moveSubmissions(fromPersonId: string, toPersonId: string): Promise<void>;
}

/** The state that wins if both people registered for the same offer. */
const precedence: readonly RegistrationState[] = [
  "CONFIRMED",
  "REQUESTED",
  "WAITLISTED",
  "REJECTED",
  "CANCELLED",
];
const ended: readonly RegistrationState[] = ["REJECTED", "CANCELLED"];

export async function transferRegistrations(
  command: TransferRegistrationsCommand,
  tx: TransferRegistrationsTransaction,
) {
  const { fromPersonId, toPersonId } = parseInput(
    transferRegistrationsCommand,
    command,
  );
  const all = await tx.loadRegistrations([fromPersonId, toPersonId]);
  const rank = ({ state }: PersonRegistration) => precedence.indexOf(state);
  const remaining = all.filter(({ personId }) => personId === toPersonId);
  for (const moved of all) {
    if (moved.personId !== fromPersonId) continue;
    const twin = remaining.find(({ bundleId }) => bundleId === moved.bundleId);
    if (!twin) {
      await tx.moveRegistration(moved.id, toPersonId);
      remaining.push(moved);
      continue;
    }
    // A submission holds each person once. The other registration takes over
    // the better state and this one stays with the archived person.
    if (rank(moved) < rank(twin)) {
      await tx.saveState(twin.id, moved.state);
      twin.state = moved.state;
    }
    if (!ended.includes(moved.state)) await tx.saveState(moved.id, "CANCELLED");
  }
  const kept = new Set<string>();
  const byPrecedence = remaining
    .filter(({ state }) => !ended.includes(state))
    .sort((a, b) => rank(a) - rank(b));
  for (const { id, offerId } of byPrecedence) {
    if (kept.has(offerId)) await tx.saveState(id, "CANCELLED");
    kept.add(offerId);
  }
  await tx.moveSubmissions(fromPersonId, toPersonId);
}

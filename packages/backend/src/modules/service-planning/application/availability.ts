import type {
  AbsenceInput,
  AbsenceView,
  PreferenceInput,
  PreferenceView,
} from "@gemeinde/contracts/service-planning";
import { UseCaseError } from "@gemeinde/foundation";

type Target = { campusId: string | null; groupIds: string[] };
type Actor = {
  personId: string;
  simulation: boolean;
  edit(target: Target): boolean;
  reason(target: Target): boolean;
};
export interface AvailabilityStore {
  person(id: string): Promise<Target | null>;
  list(personId: string): Promise<AbsenceView[]>;
  load(personId: string, id: string): Promise<AbsenceView | null>;
  save(
    personId: string,
    input: AbsenceInput,
    id?: string,
  ): Promise<AbsenceView>;
  remove(id: string): Promise<void>;
  preferences(personId: string): Promise<PreferenceView[]>;
  preference(
    personId: string,
    serviceId: string,
    input: PreferenceInput,
  ): Promise<PreferenceView | null>;
}
const forbidden = () =>
  new UseCaseError("forbidden", "Für diese Aktion fehlt die Berechtigung.");
async function permitted(
  store: AvailabilityStore,
  actor: Actor,
  personId: string,
  write = false,
) {
  const target = await store.person(personId);
  if (!target)
    throw new UseCaseError("not_found", "Die Person wurde nicht gefunden.");
  const own = actor.personId === personId;
  if ((!own && !actor.edit(target)) || (write && actor.simulation))
    throw forbidden();
  return own || actor.reason(target);
}
export async function listAbsences(
  store: AvailabilityStore,
  actor: Actor,
  personId: string,
) {
  const reveal = await permitted(store, actor, personId);
  return (await store.list(personId)).map((row) => ({
    ...row,
    reason: reveal ? row.reason : null,
  }));
}
export async function saveAbsence(
  store: AvailabilityStore,
  actor: Actor,
  personId: string,
  input: AbsenceInput,
  id?: string,
) {
  const reveal = await permitted(store, actor, personId, true);
  if (input.through < input.from)
    throw new UseCaseError(
      "invalid",
      "Das Ende darf nicht vor dem Beginn liegen.",
    );
  if (input.reason != null && !reveal) throw forbidden();
  if (id && !(await store.load(personId, id)))
    throw new UseCaseError(
      "not_found",
      "Die Abwesenheit wurde nicht gefunden.",
    );
  const row = await store.save(
    personId,
    { ...input, reason: reveal ? input.reason : undefined },
    id,
  );
  return { ...row, reason: reveal ? row.reason : null };
}
export async function deleteAbsence(
  store: AvailabilityStore,
  actor: Actor,
  personId: string,
  id: string,
) {
  await permitted(store, actor, personId, true);
  if (!(await store.load(personId, id)))
    throw new UseCaseError(
      "not_found",
      "Die Abwesenheit wurde nicht gefunden.",
    );
  await store.remove(id);
  return { ok: true } as const;
}
export async function savePreference(
  store: AvailabilityStore,
  actor: Actor,
  serviceId: string,
  input: PreferenceInput,
) {
  if (actor.simulation) throw forbidden();
  const preference = await store.preference(actor.personId, serviceId, input);
  if (!preference) throw forbidden();
  return preference;
}

export function compareAvailability(
  left: {
    absent: boolean;
    preference: PreferenceInput["preference"];
    aboveMonthlyLimit: boolean;
  },
  right: typeof left,
) {
  const preference = { PREFERRED: 0, RELUCTANT: 2 };
  const rank = (value: typeof left) =>
    value.preference ? preference[value.preference] : 1;
  return (
    Number(left.absent) - Number(right.absent) ||
    rank(left) - rank(right) ||
    Number(left.aboveMonthlyLimit) - Number(right.aboveMonthlyLimit)
  );
}

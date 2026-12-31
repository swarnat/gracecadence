import { shiftDay } from "@gemeinde/foundation";

type State = string | null;

/** Whether a change from one state to another starts the routine. */
export const startsWith = (
  trigger: { from: State; to: State },
  { from, to }: { from: State; to: State },
) =>
  from !== to &&
  trigger.to === to &&
  (trigger.from === null || trigger.from === from);

export type RoutineTemplate = { subject: string; text: string };
export type RoutinePerson = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
};

/** The placeholders that a mail of a routine may use. */
export const routineFields = (
  { firstName, lastName, email }: RoutinePerson,
  group: { name: string } | null,
) => ({
  Vorname: firstName,
  Nachname: lastName,
  Email: email,
  Gruppe: group?.name ?? null,
});

/** The follow-up that a run on a day creates. */
export function planFollowUp<Task extends { dueInDays: number }>(
  followUp: Task | null,
  today: string,
) {
  if (!followUp) return null;
  const { dueInDays, ...task } = followUp;
  return { ...task, dueOn: shiftDay(today, dueInDays) };
}

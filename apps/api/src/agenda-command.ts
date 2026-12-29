export const AGENDA_PERSON_REASSIGNMENT = Symbol("agenda person reassignment");
/** Moves a person's agenda tasks to somebody else, or to nobody. */
export type AgendaPersonReassignment = (
  fromPersonId: string,
  toPersonId: string | null,
) => Promise<void>;

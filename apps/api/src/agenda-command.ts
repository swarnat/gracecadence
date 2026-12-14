export const AGENDA_PERSON_REASSIGNMENT = Symbol("agenda person reassignment");
/** Moves a merged person's agenda assignments to the remaining person. */
export type AgendaPersonReassignment = (
  fromPersonId: string,
  toPersonId: string,
) => Promise<void>;

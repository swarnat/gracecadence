import type { SaveAgendaCommand } from "@gemeinde/contracts/agenda";
import type { Actor } from "./access";

export const AGENDA_COMMANDS = Symbol("agenda commands");

export interface AgendaCommands {
  save(actor: Actor, command: SaveAgendaCommand): Promise<void>;
}

export const AGENDA_PERSON_REASSIGNMENT = Symbol("agenda person reassignment");
export type AgendaPersonReassignment = (
  fromPersonId: string,
  toPersonId: string,
) => Promise<void>;

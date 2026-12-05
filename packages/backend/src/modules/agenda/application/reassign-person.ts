import {
  reassignAgendaPersonCommand,
  type ReassignAgendaPersonCommand,
} from "@gemeinde/contracts/agenda";
import { UseCaseError } from "@gemeinde/foundation";
import type { AgendaItem } from "../domain/agenda.js";

export interface AgendaReassignmentTransaction {
  findAssignments(
    personId: string,
  ): Promise<{ id: string; items: AgendaItem[] }[]>;
  updateAssignments(id: string, items: AgendaItem[]): Promise<void>;
}

export async function reassignAgendaPerson(
  command: ReassignAgendaPersonCommand,
  tx: AgendaReassignmentTransaction,
) {
  const parsed = reassignAgendaPersonCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      "Für die Umbuchung sind zwei Personen erforderlich.",
    );
  const { fromPersonId, toPersonId } = parsed.data;
  if (fromPersonId === toPersonId) return;

  for (const agenda of await tx.findAssignments(fromPersonId)) {
    const items = agenda.items.map((item) => ({
      ...item,
      tasks: item.tasks.map((task) =>
        task.personId === fromPersonId
          ? { ...task, personId: toPersonId }
          : task,
      ),
    }));
    await tx.updateAssignments(agenda.id, items);
  }
}

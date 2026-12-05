import type { AgendaChangeTasks } from "@gemeinde/contracts/agenda";
import type { EventChangePreview } from "@gemeinde/contracts/events";
import type { AssignmentChangePreview } from "@gemeinde/contracts/service-planning";
import { UseCaseError } from "@gemeinde/foundation";
import { eventSchedule } from "../domain/schedule.js";

export async function previewEventChange(
  input: Parameters<typeof eventSchedule>[0],
  event: {
    id: string;
    revision: number;
    editable: boolean;
    validVenue: boolean;
  },
  assignments: AssignmentChangePreview,
  agenda: AgendaChangeTasks,
  bookings: () => Promise<EventChangePreview["bookings"]>,
  visible: Parameters<AssignmentChangePreview["people"]>[3],
): Promise<EventChangePreview> {
  if (!event.editable)
    throw new UseCaseError(
      "forbidden",
      "Für diese Aktion fehlt die Berechtigung.",
    );
  if (!event.validVenue)
    throw new UseCaseError("not_found", "Der Ort wurde nicht gefunden.");
  const period = eventSchedule(input);
  const [services, tasks, reservations] = await Promise.all([
    assignments.list(event.id),
    agenda(event.id),
    bookings(),
  ]);
  const ids = [
    ...new Set([...services, ...tasks].map(({ personId }) => personId)),
  ];
  const people = await assignments.people(ids, event.id, period, visible);
  const impact = (id: string) =>
    people.get(id) ?? { person: null, absent: false, overlap: false };
  return {
    revision: event.revision,
    assignments: services.map(({ personId, ...row }) => ({
      ...row,
      ...impact(personId),
    })),
    tasks: tasks.map(({ personId, title }) => ({ title, ...impact(personId) })),
    bookings: reservations,
  };
}

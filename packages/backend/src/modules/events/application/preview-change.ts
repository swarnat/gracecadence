import type { AgendaChangeTasks } from "@gemeinde/contracts/agenda";
import type { EventChangePreview } from "@gemeinde/contracts/events";
import type { AssignmentChangePreview } from "@gemeinde/contracts/service-planning";
import { requireAllowed, UseCaseError } from "@gemeinde/foundation";
import { eventSchedule } from "../domain/schedule.js";

export async function previewEventChange(
  input: Parameters<typeof eventSchedule>[0],
  event: {
    id: string;
    revision: number;
    editable: boolean;
    validVenue: boolean;
  },
  {
    assignments,
    agenda,
    bookings,
    visible,
  }: {
    assignments: AssignmentChangePreview;
    agenda: AgendaChangeTasks;
    bookings: () => Promise<EventChangePreview["bookings"]>;
    /** Whether the actor may see a person's absences and overlaps. */
    visible: Parameters<AssignmentChangePreview["people"]>[3];
  },
): Promise<EventChangePreview> {
  requireAllowed(event.editable);
  if (!event.validVenue)
    throw UseCaseError.notFound("Der Ort wurde nicht gefunden.");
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

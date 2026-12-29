import {
  resourceCommands,
  type AnnotateBookingCommand,
} from "@gemeinde/contracts/resources";
import {
  assertWritable,
  parseInput,
  requireAllowed,
  requireFound,
  UseCaseError,
} from "@gemeinde/foundation";
import { mayAnnotate, takesNote } from "../domain/note.js";
import {
  bookingRights,
  requireContact,
  resourceMissing,
  type ResourceActor,
  type ResourceStore,
} from "./resources.js";

/** Records later what a booking by hand is for, and for whom. */
export async function annotateBooking(
  actor: ResourceActor,
  command: AnnotateBookingCommand,
  port: Pick<ResourceStore, "loadBooking" | "mayChoose" | "saveNote">,
) {
  const { bookingId, input } = parseInput(resourceCommands.annotate, command);
  assertWritable(actor);
  const booking = requireFound(
    await port.loadBooking(bookingId),
    resourceMissing,
  );
  requireAllowed(mayAnnotate(booking, bookingRights(actor, booking.resource)));
  if (!takesNote(booking))
    throw UseCaseError.conflict(
      "Den Zweck kannst du nur bei gültigen Buchungen von Hand ändern.",
    );
  // The current contact may stay, even if the actor could not choose it.
  if (input.contactId !== booking.contactId)
    await requireContact(port, input.contactId);
  await port.saveNote(bookingId, input);
  return { ok: true } as const;
}

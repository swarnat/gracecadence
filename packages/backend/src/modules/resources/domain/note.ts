import type { BookingStatus } from "./booking.js";

/** Who wants to change the note about a booking, with the rights for it. */
export type NoteEditor = {
  personId: string;
  books: boolean;
  manages: boolean;
};

/**
 * Bookings by hand carry a note as long as they count. The others name the
 * event or meeting that needs them.
 */
export const takesNote = ({
  occasion,
  status,
}: {
  occasion: object | null;
  status: BookingStatus;
}) => !occasion && (status === "REQUESTED" || status === "CONFIRMED");

export const mayAnnotate = (
  { requestedById }: { requestedById: string | null },
  { personId, books, manages }: NoteEditor,
) => manages || (books && requestedById === personId);

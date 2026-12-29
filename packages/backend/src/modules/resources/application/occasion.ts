import type { GroupInput, GroupTypeInput } from "@gemeinde/contracts/groups";
import type { BookingView } from "@gemeinde/contracts/resources";

/** The event, appointment or meeting that needs a booking. */
export type BookingOccasion = { title: string } & (
  | { kind: "appointment"; campusId: string; eventGroupId: string | null }
  | {
      kind: "meeting";
      group: {
        id: string;
        name: string;
        campusId: string | null;
        state: GroupInput["state"];
        purpose: GroupTypeInput["purpose"];
        /** Whether the viewer belongs to the group today. */
        isMember: boolean;
      };
    }
);
export type OccasionSource = {
  requestedById: string | null;
  /** Name of the requester. */
  requestedBy: string | null;
  /** What a booking by hand is for. */
  purpose: string | null;
  /** The person a booking by hand is for. */
  contactId: string | null;
  bookedFor: string | null;
  occasion: BookingOccasion | null;
};
type Viewer = {
  personId: string;
  /** Whether the person decides about the resource or manages it. */
  responsible: boolean;
  /** Whether the calendar or the group shows the occasion to the person. */
  seesOccasion(occasion: BookingOccasion): boolean;
};
type ShownOccasion = Pick<
  BookingView,
  "occasion" | "requestedBy" | "bookedFor"
>;

/** Everything about the booking, for those who asked or are responsible. */
export function fullOccasion({
  occasion,
  purpose,
  requestedBy,
  bookedFor,
}: OccasionSource): ShownOccasion {
  const title = occasion?.title ?? purpose;
  const groupName = occasion?.kind === "meeting" ? occasion.group.name : null;
  return {
    occasion: title ? { title, groupName } : null,
    requestedBy,
    bookedFor,
  };
}

/** What a booking is for and who asked, as far as the viewer may know. */
export function visibleOccasion(
  booking: OccasionSource,
  viewer: Viewer,
): ShownOccasion {
  const full = fullOccasion(booking);
  if (viewer.responsible || booking.requestedById === viewer.personId)
    return full;
  const seen = !!booking.occasion && viewer.seesOccasion(booking.occasion);
  return {
    occasion: seen ? full.occasion : null,
    requestedBy: null,
    bookedFor: null,
  };
}

type Editor = { personId: string; books: boolean; manages: boolean };

/** Bookings by hand carry a note as long as they count. */
export const takesNote = ({
  occasion,
  status,
}: Pick<OccasionSource, "occasion"> & Pick<BookingView, "status">) =>
  !occasion && (status === "REQUESTED" || status === "CONFIRMED");

export const mayAnnotate = (
  { requestedById }: Pick<OccasionSource, "requestedById">,
  { personId, books, manages }: Editor,
) => manages || (books && requestedById === personId);

/** The note for the form of those who may change it. */
export const editableNote = (
  booking: OccasionSource & Pick<BookingView, "status">,
  editor: Editor,
): BookingView["note"] =>
  takesNote(booking) && mayAnnotate(booking, editor)
    ? { purpose: booking.purpose ?? "", contactId: booking.contactId }
    : null;

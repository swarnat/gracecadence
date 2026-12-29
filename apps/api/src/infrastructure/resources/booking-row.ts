import type { Prisma } from "@prisma/client";
import type { Booking, BookingOccasion } from "@gemeinde/backend/resources";

const personName = { select: { firstName: true, lastName: true } } as const;
const fullName = (person: { firstName: string; lastName: string } | null) =>
  person && `${person.firstName} ${person.lastName}`;

/**
 * A booking with its requester and with whatever needs it. The filter finds
 * the current memberships of the viewer.
 */
export const bookingDetails = (own: Prisma.MembershipWhereInput) =>
  ({
    requestedBy: personName,
    contact: personName,
    appointment: {
      select: {
        title: true,
        seriesId: true,
        venue: { select: { campusId: true } },
        event: {
          select: {
            eventGroupId: true,
            eventGroup: { select: { campusId: true } },
          },
        },
      },
    },
    meeting: {
      select: {
        title: true,
        seriesId: true,
        group: {
          select: {
            id: true,
            name: true,
            campusId: true,
            state: true,
            type: { select: { purpose: true } },
            memberships: {
              where: own,
              select: { id: true },
              take: 1,
            },
          },
        },
      },
    },
  }) satisfies Prisma.BookingInclude;

type Row = Prisma.BookingGetPayload<{
  include: ReturnType<typeof bookingDetails>;
}>;

function occasionOf({
  meeting,
  appointment,
}: Pick<Row, "meeting" | "appointment">): BookingOccasion | null {
  if (meeting) {
    const { memberships, type, ...group } = meeting.group;
    return {
      kind: "meeting",
      title: meeting.title,
      group: {
        ...group,
        purpose: type.purpose,
        isMember: memberships.length > 0,
      },
    };
  }
  if (!appointment) return null;
  const { event, venue, title } = appointment;
  return {
    kind: "appointment",
    title,
    campusId: event?.eventGroup.campusId ?? venue.campusId,
    eventGroupId: event?.eventGroupId ?? null,
  };
}

export function bookingRow<Extended extends Row>({
  meeting,
  appointment,
  requestedBy,
  contact,
  ...booking
}: Extended) {
  return {
    ...booking,
    seriesId: meeting?.seriesId ?? appointment?.seriesId ?? null,
    occasion: occasionOf({ meeting, appointment }),
    requestedBy: fullName(requestedBy),
    bookedFor: fullName(contact),
  } satisfies Booking;
}

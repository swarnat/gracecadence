import { UseCaseError } from "@gemeinde/foundation";

export type EventSchedule = {
  title: string;
  venueId: string;
  startsAt: Date;
  endsAt: Date;
};

export function eventSchedule(input: {
  title: string;
  venueId: string;
  startsAt: string;
  endsAt: string;
}): EventSchedule {
  const { title, venueId } = input;
  const startsAt = new Date(input.startsAt);
  const endsAt = new Date(input.endsAt);
  if (!(startsAt < endsAt))
    throw new UseCaseError("invalid", "Das Ende muss nach dem Beginn liegen.");
  return { title, venueId, startsAt, endsAt };
}

export function scheduleMoved(previous: EventSchedule, next: EventSchedule) {
  return (
    previous.venueId !== next.venueId ||
    +previous.startsAt !== +next.startsAt ||
    +previous.endsAt !== +next.endsAt
  );
}

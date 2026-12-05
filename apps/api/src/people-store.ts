import type { DatabaseReadClient } from "./database";
import type { PeopleActor } from "@gemeinde/backend/people";
import type { PersonInput } from "@gemeinde/contracts/people";
import type { Permission } from "@gemeinde/shared";
import type { Person } from "@prisma/client";
import { allows, type Actor } from "./access";
import { activeMemberships, dateObject } from "./primitives";

export const membershipSelect = {
  where: activeMemberships(),
  select: { groupId: true },
};
export function writable(data: Partial<PersonInput>) {
  return {
    ...data,
    birthDate:
      typeof data.birthDate === "string"
        ? dateObject(data.birthDate)
        : data.birthDate,
  };
}

export function target(
  person: Person & { memberships: { groupId: string }[] },
) {
  return {
    campusId: person.campusId,
    groupIds: person.memberships.map((entry) => entry.groupId),
  };
}

export function visibleLevel(
  actor: Actor,
  person: Parameters<typeof target>[0],
  permission: Permission = "person.read",
) {
  return (
    [5, 4, 3, 2, 1].find((level) =>
      allows(actor.rights, permission, target(person), level),
    ) ?? 0
  );
}

export function loadPerson(db: DatabaseReadClient, id: string) {
  return db.person.findUnique({
    where: { id },
    include: {
      memberships: { ...membershipSelect, where: activeMemberships() },
    },
  });
}

export function peopleActor(actor: Actor): PeopleActor {
  return {
    simulation: actor.simulation,
    allows: (permission, scope, level) =>
      allows(actor.rights, permission, scope, level),
  };
}

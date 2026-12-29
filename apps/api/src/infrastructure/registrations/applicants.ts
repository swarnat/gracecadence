import type { OwnRegistrationReads } from "@gemeinde/backend/registrations";
import { personFields } from "@gemeinde/contracts/people";
import type { Prisma } from "@prisma/client";
import { personWhere, type Actor } from "../../access";
import type { DatabaseReadClient } from "../../database";
import { dateLabel } from "../../primitives";

type Applicants = ReturnType<OwnRegistrationReads["loadApplicants"]>;
/** Relationships and the birth date are visible from this level. */
const relationshipLevel = 2;

async function family(
  db: DatabaseReadClient,
  personId: string,
  visible: {
    person?: Prisma.PersonWhereInput;
    parent?: Prisma.PersonWhereInput;
  },
): Applicants {
  const people = await db.person.findMany({
    where: {
      archivedAt: null,
      AND: [visible.person ?? {}],
      OR: [
        { id: personId },
        {
          // The source of the relation is the child, the target its parent.
          outgoing: {
            some: {
              targetId: personId,
              kind: "PARENT",
              archivedAt: null,
              target: visible.parent,
            },
          },
        },
      ],
    },
    select: { id: true, firstName: true, lastName: true, birthDate: true },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }, { id: "asc" }],
  });
  return people
    .map(({ birthDate, ...person }) => ({
      ...person,
      birthDate: birthDate && dateLabel(birthDate),
    }))
    .sort((a, b) => Number(b.id === personId) - Number(a.id === personId));
}

/** The person and their children. */
export const loadApplicants = (db: DatabaseReadClient, personId: string) =>
  family(db, personId, {});

/** The same people, as far as the actor may see them and the relationship. */
export const loadVisibleApplicants = (
  db: DatabaseReadClient,
  actor: Actor,
  personId: string,
) =>
  family(db, personId, {
    person: personWhere(actor),
    parent: personWhere(actor, "person.read", relationshipLevel),
  });

export async function seesBirthDate(
  db: DatabaseReadClient,
  actor: Actor,
  id: string,
) {
  const visible = personWhere(actor, "person.read", personFields.birthDate);
  return !!(await db.person.findFirst({
    where: { id, AND: [visible] },
    select: { id: true },
  }));
}

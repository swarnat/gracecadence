import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import { customValues } from "@gemeinde/contracts/event-data";
import type { Database } from "../../database";

const nameSelect = { select: { firstName: true, lastName: true } } as const;
const fullName = (person: { firstName: string; lastName: string }) =>
  person.firstName + " " + person.lastName;
const groupName = { group: { select: { name: true } } } as const;

/** Registrations with their answers, and submissions with the names in them. */
export const createRegistrationDisclosure =
  (database: Database): DisclosureOf<"registrations" | "submissions"> =>
  async (personIds) => {
    const db = database.readClient("registrations");
    const theirs = { in: personIds };
    const registrations = await db.registration.findMany({
      where: { personId: theirs },
      select: {
        state: true,
        values: true,
        role: { select: { name: true } },
        bundle: {
          select: {
            submittedAt: true,
            submittedBy: nameSelect,
            offer: {
              select: {
                ...groupName,
                fields: {
                  select: { id: true, label: true },
                  orderBy: { position: "asc" },
                },
              },
            },
          },
        },
      },
      orderBy: { bundle: { submittedAt: "desc" } },
    });
    const submissions = await db.registrationBundle.findMany({
      where: { submittedById: theirs },
      select: {
        submittedAt: true,
        offer: { select: groupName },
        registrations: { select: { person: nameSelect } },
      },
      orderBy: { submittedAt: "desc" },
    });
    return {
      registrations: registrations.map(({ state, values, role, bundle }) => {
        const answers = customValues.parse(values);
        return {
          offer: bundle.offer.group.name,
          role: role.name,
          registrationState: state,
          submittedAt: bundle.submittedAt.toISOString(),
          submittedBy: fullName(bundle.submittedBy),
          answers: bundle.offer.fields.flatMap(({ id, label }) => {
            const value = answers[id];
            return value === undefined ? [] : [{ label, value }];
          }),
        };
      }),
      submissions: submissions.map((bundle) => ({
        offer: bundle.offer.group.name,
        submittedAt: bundle.submittedAt.toISOString(),
        people: bundle.registrations.map(({ person }) => fullName(person)),
      })),
    };
  };

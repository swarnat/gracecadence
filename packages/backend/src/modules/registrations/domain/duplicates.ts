type Known = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
};

const fullName = ({ firstName, lastName }: Omit<Known, "id" | "email">) =>
  `${firstName} ${lastName}`.toLowerCase();

/** Whether both have the same name. */
export const sameName = (
  a: Omit<Known, "id" | "email">,
  b: Omit<Known, "id" | "email">,
) => fullName(a) === fullName(b);

/** Those of `people` who share the name or mail address with somebody else. */
export function possibleDuplicates<Person extends Known>(
  people: readonly Person[],
  known: readonly Known[],
) {
  return people.filter((person) =>
    known.some(
      (other) =>
        other.id !== person.id &&
        (sameName(person, other) ||
          (!!person.email &&
            person.email.toLowerCase() === other.email?.toLowerCase())),
    ),
  );
}

/** An entry of a searchable choice. */
export type Choice<Id> = { id: Id; name: string };

/** Case, accents and umlaut dots do not matter while searching. */
const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase("de");

/** The choices that contain every typed word, in any order. */
export function matchingChoices<Id>(
  choices: readonly Choice<Id>[],
  typed: string,
) {
  const words = plain(typed).split(/\s+/u).filter(Boolean);
  return choices.filter(({ name }) => {
    const text = plain(name);
    return words.every((word) => text.includes(word));
  });
}

/** People as choices, by their full name. */
export const personChoices = (
  people: readonly { id: string; firstName: string; lastName: string }[],
): Choice<string>[] =>
  people.map(({ id, firstName, lastName }) => ({
    id,
    name: `${firstName} ${lastName}`,
  }));

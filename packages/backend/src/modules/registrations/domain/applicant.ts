import { UseCaseError } from "@gemeinde/foundation";

type AgeLimits = {
  startsOn: string;
  minAge: number | null;
  maxAge: number | null;
};

/** Age in years on a day; both are calendar days as `YYYY-MM-DD`. */
export function ageOn(birthDate: string, day: string) {
  const years = Number(day.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return day.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/** Raises `invalid` unless the person has the right age on the first day. */
export function assertAge(
  person: { firstName: string; birthDate: string | null },
  { startsOn, minAge, maxAge }: AgeLimits,
) {
  if (minAge === null && maxAge === null) return;
  if (!person.birthDate)
    throw UseCaseError.invalid(
      `Für ${person.firstName} ist kein Geburtsdatum hinterlegt. Bitte wende dich an das Büro.`,
    );
  const age = ageOn(person.birthDate, startsOn);
  if ((minAge !== null && age < minAge) || (maxAge !== null && age > maxAge))
    throw UseCaseError.invalid(
      `${person.firstName} liegt am ersten Tag nicht in der vorgesehenen Altersgruppe.`,
    );
}

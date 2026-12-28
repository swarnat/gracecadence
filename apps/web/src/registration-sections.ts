import type { OfferRegistration, Registration } from "./types";

const registrationSections = [
  "REQUESTED",
  "WAITLISTED",
  "CONFIRMED",
  "ended",
] as const;
type SectionKey = (typeof registrationSections)[number];
export type RegistrationGroup = {
  /** Id of the submission. */
  id: string;
  registrations: [OfferRegistration, ...OfferRegistration[]];
};

/** Whether new registrations got their places or wait. */
export const outcomeOf = (changed: Registration[]) =>
  changed.some(({ state }) => state === "WAITLISTED") ? "waiting" : "confirmed";

function sectionOf({ state, left }: OfferRegistration): SectionKey {
  return left || state === "REJECTED" || state === "CANCELLED"
    ? "ended"
    : state;
}

/**
 * The sections that are not empty. Registrations of one submission form a group
 * and keep the order in which places are given away.
 */
export function groupRegistrations(registrations: OfferRegistration[]) {
  return registrationSections.flatMap((key) => {
    const groups = new Map<string, RegistrationGroup>();
    let count = 0;
    for (const item of registrations) {
      if (sectionOf(item) !== key) continue;
      count += 1;
      const group = groups.get(item.submissionId);
      if (group) group.registrations.push(item);
      else
        groups.set(item.submissionId, {
          id: item.submissionId,
          registrations: [item],
        });
    }
    return count ? [{ key, count, groups: [...groups.values()] }] : [];
  });
}

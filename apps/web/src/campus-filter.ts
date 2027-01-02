import type { NamedRecord } from "./types";

const storageKey = "campus";

/** The campus chosen last on this device; empty for all. */
export const rememberedCampus = () => localStorage.getItem(storageKey) ?? "";
export function rememberCampus(id: string) {
  if (id) localStorage.setItem(storageKey, id);
  else localStorage.removeItem(storageKey);
}

/** Campuses with an event group that the person may see. */
export const campusChoices = (
  campuses: readonly NamedRecord[],
  groups: readonly { campusId: string }[],
) => campuses.filter(({ id }) => groups.some((group) => group.campusId === id));

/** The remembered campus, unless it cannot be chosen here. */
export const usableCampus = (
  choices: readonly { id: string }[],
  remembered: string,
) =>
  choices.length > 1 && choices.some(({ id }) => id === remembered)
    ? remembered
    : "";

/** What belongs to no campus concerns everybody and stays visible. */
export const inCampus = (chosen: string, campusId: string | null) =>
  !chosen || !campusId || campusId === chosen;

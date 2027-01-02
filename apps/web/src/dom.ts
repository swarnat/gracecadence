/** Typed access to DOM event targets instead of `event.target as …` casts. */

/** Files chosen in the `<input type="file">` that fired the event. */
export function chosenFiles(event: Event): File[] {
  return event.target instanceof HTMLInputElement
    ? [...(event.target.files ?? [])]
    : [];
}

/** The value chosen in the `<select>` that fired the event. */
export const chosenOption = (event: Event) =>
  event.target instanceof HTMLSelectElement ? event.target.value : "";

/** Selects the whole text of the focused field, for example to copy a link. */
export function selectAll(event: Event) {
  if (
    event.target instanceof HTMLInputElement ||
    event.target instanceof HTMLTextAreaElement
  )
    event.target.select();
}

/** Tells the surrounding form about a change that fires no native event. */
export function announceChange(element: Element | null) {
  element?.dispatchEvent(new Event("change", { bubbles: true }));
}

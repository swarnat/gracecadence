import { expect, type Locator } from "@playwright/test";

/** Entries of the open list; plain selects have options outside a listbox. */
const optionsOf = (select: Locator, name?: string) =>
  select.page().getByRole("listbox").getByRole("option", { name });

/** Opens a searchable choice and returns its entries. */
export async function openChoice(select: Locator) {
  await select.click();
  const options = optionsOf(select);
  await expect(options.first()).toBeVisible();
  return options;
}

/** Searches for an entry of a searchable choice and takes it. */
export async function choose(select: Locator, name: string) {
  await select.click();
  await select.fill(name);
  const options = optionsOf(select, name);
  await options.click();
  await expect(options).toHaveCount(0);
}

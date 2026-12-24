import { expect, it } from "vitest";
import { useTypeFilter } from "./type-filter";

it("offers each used type once and narrows the list to the chosen one", () => {
  const camp = { id: "camp", name: "Freizeit" };
  const festival = { id: "festival", name: "Festival" };
  const items = [{ type: camp }, { type: festival }, { type: { ...camp } }];
  const { typeId, types, shown } = useTypeFilter(() => items);
  expect(types.value).toEqual([camp, festival]);
  expect(shown.value).toHaveLength(3);
  typeId.value = "festival";
  expect(shown.value).toEqual([{ type: festival }]);
});

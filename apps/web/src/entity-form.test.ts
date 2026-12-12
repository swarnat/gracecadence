import { describe, expect, it, vi } from "vitest";
import { useEntityForm } from "./entity-form";

type Item = { id: string; name: string; roles: string[] };
type Draft = { name: string; roles: string[] };

function setup() {
  const create = vi.fn<(draft: Draft) => Promise<void>>(() =>
    Promise.resolve(),
  );
  const update = vi.fn<(id: string, draft: Draft) => Promise<void>>(() =>
    Promise.resolve(),
  );
  const reload = vi.fn(() => Promise.resolve());
  const form = useEntityForm<Item, Draft>({
    empty: () => ({ name: "", roles: [""] }),
    fromItem: (item) => ({ name: item.name, roles: [...item.roles] }),
    create,
    update,
    reload,
  });
  return { form, create, update, reload };
}

describe("useEntityForm", () => {
  it("creates a new record, then resets and reloads", async () => {
    const { form, create, update, reload } = setup();
    form.draft.value.name = "Technik";
    await form.save();
    expect(create).toHaveBeenCalledWith({ name: "Technik", roles: [""] });
    expect(update).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
    expect(form.draft.value).toEqual({ name: "", roles: [""] });
  });

  it("updates the record opened with edit()", async () => {
    const { form, create, update } = setup();
    form.edit({ id: "t1", name: "Musik", roles: ["Leitung"] });
    expect(form.id.value).toBe("t1");
    form.draft.value.name = "Lobpreis";
    await form.save();
    expect(update).toHaveBeenCalledWith("t1", {
      name: "Lobpreis",
      roles: ["Leitung"],
    });
    expect(create).not.toHaveBeenCalled();
    expect(form.id.value).toBe("");
  });

  it("returns to a new record with edit() without argument", () => {
    const { form } = setup();
    form.edit({ id: "t1", name: "Musik", roles: [] });
    form.edit();
    expect(form.id.value).toBe("");
    expect(form.draft.value).toEqual({ name: "", roles: [""] });
  });

  it("keeps the draft when saving fails", async () => {
    const { form, create, reload } = setup();
    create.mockRejectedValueOnce(new Error("Konflikt"));
    form.draft.value.name = "Doppelt";
    await expect(form.save()).rejects.toThrow("Konflikt");
    expect(form.draft.value.name).toBe("Doppelt");
    expect(reload).not.toHaveBeenCalled();
  });
});

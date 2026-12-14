import { ref, type Ref } from "vue";

type EntityFormOptions<Item extends { id: string }, Draft> = {
  /** Draft for a new record. */
  empty: () => Draft;
  /** Draft for editing an existing record. */
  fromItem: (item: Item) => Draft;
  create: (draft: Draft) => Promise<unknown>;
  update: (id: string, draft: Draft) => Promise<unknown>;
  /** Loads the list again after saving. */
  reload?: () => Promise<unknown>;
};

/**
 * Create-or-edit form for one record of a list: `edit(item)` opens a record,
 * `edit()` resets to a new one, `save()` creates or updates, resets and reloads.
 */
export function useEntityForm<Item extends { id: string }, Draft>(
  options: EntityFormOptions<Item, Draft>,
) {
  const id = ref("");
  // The cast keeps the declared draft type instead of Vue's unwrapped type.
  const draft = ref(options.empty()) as Ref<Draft>;
  function edit(item?: Item) {
    id.value = item?.id ?? "";
    draft.value = item ? options.fromItem(item) : options.empty();
  }
  async function save() {
    if (id.value) await options.update(id.value, draft.value);
    else await options.create(draft.value);
    edit();
    await options.reload?.();
  }
  return { id, draft, edit, save };
}

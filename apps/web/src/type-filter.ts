import { computed, ref } from "vue";

/** Narrows a list to one group type; the empty id shows all. */
export function useTypeFilter<T extends { type: { id: string; name: string } }>(
  items: () => readonly T[],
) {
  const typeId = ref("");
  /** The types in use, for the choice. */
  const types = computed(() => [
    ...new Map(items().map(({ type }) => [type.id, type])).values(),
  ]);
  const shown = computed(() =>
    items().filter(({ type }) => !typeId.value || type.id === typeId.value),
  );
  return { typeId, types, shown };
}

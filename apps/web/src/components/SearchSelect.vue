<script setup lang="ts" generic="Id extends string | null | undefined">
import { computed, ref, useId, useTemplateRef } from "vue";
import { announceChange } from "../dom";
import { matchingChoices, type Choice } from "../option-search";

/**
 * A choice with a search field, for lists that grow with the parish. Short
 * fixed lists use a plain select. `choices` includes the entry for "nothing"
 * or "all", if there is one.
 */
defineOptions({ inheritAttrs: false });
const model = defineModel<Id>({ required: true });
const props = defineProps<{
  label: string;
  choices: readonly Choice<Id>[];
  required?: boolean;
  disabled?: boolean;
}>();
/** Only after a choice by the user, when the model has the new value. */
const emit = defineEmits<{ change: [] }>();
const id = useId();
const root = useTemplateRef<HTMLElement>("root");
const typed = ref("");
const shown = computed(() => matchingChoices(props.choices, typed.value));
/** Stays empty until the choices are there, instead of showing an id. */
const chosen = computed(() =>
  props.choices.some((choice) => choice.id === model.value)
    ? model.value
    : undefined,
);
/** Triangle; the app ships no icon font. */
const arrow = "M7 10l5 5 5-5z";

function filter(value: string, update: (apply: () => void) => void) {
  update(() => {
    typed.value = value;
  });
}
/** Typing replaces the chosen name instead of continuing it. */
function selectText(event: Event) {
  if (event.target instanceof HTMLInputElement) event.target.select();
}
function choose(value: Id) {
  model.value = value;
  emit("change");
  // Like a plain select, for whoever listens to the whole form.
  announceChange(root.value);
}
</script>

<template>
  <div ref="root" class="search-select">
    <label :for="id">{{ label }}</label>
    <q-select
      :for="id"
      :model-value="chosen"
      :options="shown"
      :disable="disabled"
      option-value="id"
      option-label="name"
      emit-value
      map-options
      use-input
      hide-selected
      fill-input
      input-debounce="0"
      outlined
      dense
      :dropdown-icon="arrow"
      :required="required && !model"
      :aria-label="label"
      v-bind="$attrs"
      @filter="filter"
      @focus="selectText"
      @update:model-value="choose"
    >
      <template #no-option>
        <q-item>
          <q-item-section class="muted">{{
            $t("common.noMatch")
          }}</q-item-section>
        </q-item>
      </template>
    </q-select>
  </div>
</template>

<style scoped>
.search-select {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  font: var(--type-label);
}
</style>

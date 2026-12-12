<script setup lang="ts">
import { computed } from "vue";
import type { EventField, FieldValues } from "../types";

/** Checkboxes to delete stored values of fields that are hidden now. */
const props = defineProps<{ fields: EventField[]; values: FieldValues }>();
const clear = defineModel<string[]>({ required: true });
const hidden = computed(() =>
  props.fields.filter(
    (field) => field.archived && Object.hasOwn(props.values, field.id),
  ),
);
</script>

<template>
  <label v-for="field in hidden" :key="field.id" class="check">
    <input v-model="clear" type="checkbox" :value="field.id" />
    {{ $t("events.data.clearHidden", { label: field.label }) }}
  </label>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { EventField, FieldValue, FieldValues } from "../types";

const props = defineProps<{ fields: EventField[] }>();
const values = defineModel<FieldValues>({ required: true });
const active = computed(() => props.fields.filter((field) => !field.archived));
const oldOption = (field: EventField, value: FieldValue | undefined) =>
  typeof value === "string" && value && !field.options.includes(value)
    ? value
    : undefined;
function setText(id: string, event: Event) {
  if (event.target instanceof HTMLTextAreaElement)
    values.value[id] = event.target.value;
}
</script>

<template>
  <label v-for="field in active" :key="field.id" class="field">
    <span
      >{{ field.label
      }}<span v-if="field.required" aria-hidden="true"> *</span></span
    >
    <textarea
      v-if="field.kind === 'NOTE'"
      :value="String(values[field.id] ?? '')"
      rows="4"
      maxlength="5000"
      :required="field.required"
      @input="setText(field.id, $event)"
    ></textarea>
    <select
      v-else-if="field.kind === 'CHOICE'"
      v-model="values[field.id]"
      :required="field.required"
    >
      <option value="">{{ $t("common.choose") }}</option>
      <option
        v-if="oldOption(field, values[field.id])"
        :value="values[field.id]"
      >
        {{ $t("events.fields.previousValue", { value: values[field.id] }) }}
      </option>
      <option v-for="option in field.options" :key="option" :value="option">
        {{ option }}
      </option>
    </select>
    <select
      v-else-if="field.kind === 'YES_NO'"
      v-model="values[field.id]"
      :required="field.required"
    >
      <option value="">{{ $t("common.choose") }}</option>
      <option :value="true">{{ $t("common.yes") }}</option>
      <option :value="false">{{ $t("common.no") }}</option>
    </select>
    <input
      v-else-if="field.kind === 'NUMBER'"
      v-model.number="values[field.id]"
      type="number"
      step="any"
      min="-1000000000000"
      max="1000000000000"
      :required="field.required"
    />
    <input
      v-else-if="field.kind === 'DATE'"
      v-model="values[field.id]"
      type="date"
      :required="field.required"
    />
    <input
      v-else
      v-model="values[field.id]"
      type="text"
      maxlength="300"
      :required="field.required"
    />
  </label>
</template>

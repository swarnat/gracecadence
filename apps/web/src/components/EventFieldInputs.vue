<script setup lang="ts">
import { computed } from "vue";
import type { EventField, FieldValue, FieldValues, FormField } from "../types";

/** Numbers for the reports have a unit and are never negative. */
type Field = FormField & Pick<EventField, "fact">;
const limit = 1e12;
const lowest = ({ fact }: Field) => (fact ? 0 : -limit);
function step({ fact }: Field) {
  if (!fact) return "any";
  return fact.unit === "EURO" ? "0.01" : "1";
}

const props = defineProps<{ fields: Field[] }>();
const values = defineModel<FieldValues>({ required: true });
const active = computed(() => props.fields.filter((field) => !field.archived));
const oldOption = (field: FormField, value: FieldValue | undefined) =>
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
      :step="step(field)"
      :min="lowest(field)"
      :max="limit"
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

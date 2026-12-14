<script setup lang="ts">
import { displayValue, type DisplayField } from "../event-fields";

defineProps<{ fields: DisplayField[] }>();
</script>

<template>
  <dl v-if="fields.length" class="field-values">
    <div v-for="field in fields" :key="field.id">
      <dt>
        {{ field.label
        }}<span v-if="field.archived" class="muted">
          {{ $t("events.fields.hidden") }}</span
        >
      </dt>
      <dd>{{ displayValue(field.kind, field.value) }}</dd>
    </div>
  </dl>
</template>

<style scoped>
.field-values {
  display: grid;
  gap: var(--space-2) var(--space-4);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  margin: 0;
}
.field-values dt {
  font-weight: 650;
}
.field-values dd {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

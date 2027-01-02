<script setup lang="ts">
/** Narrows a list; stays hidden while there is nothing to choose. */
const model = defineModel<string>({ required: true });
defineProps<{
  label: string;
  /** Text of the choice that shows everything. */
  all: string;
  choices: readonly { id: string; name: string }[];
}>();
</script>

<template>
  <label v-if="choices.length > 1" class="field"
    >{{ label }}
    <select v-model="model">
      <option value="">{{ all }}</option>
      <option v-for="{ id, name } in choices" :key="id" :value="id">
        {{ name }}
      </option>
    </select>
  </label>
</template>

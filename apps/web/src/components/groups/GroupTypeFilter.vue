<script setup lang="ts">
import type { NamedRecord } from "../../types";

/** Id of the chosen group type; empty shows all. */
const typeId = defineModel<string>({ required: true });
defineProps<{ types: Pick<NamedRecord, "id" | "name">[] }>();
</script>

<template>
  <label class="field"
    >{{ $t("group.type") }}
    <select v-model="typeId">
      <option value="">{{ $t("group.allTypes") }}</option>
      <option v-for="type in types" :key="type.id" :value="type.id">
        {{ type.name }}
      </option>
    </select></label
  >
</template>

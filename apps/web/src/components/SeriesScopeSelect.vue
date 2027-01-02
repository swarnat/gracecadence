<script setup lang="ts">
import type { SeriesScope } from "../types";

/** How many events of a series an action concerns. */
const scope = defineModel<SeriesScope>({ required: true });
defineProps<{ label: string }>();
</script>

<template>
  <label class="field"
    >{{ label }}
    <select v-model="scope">
      <option value="single">{{ $t("series.single") }}</option>
      <option value="following">{{ $t("series.following") }}</option>
      <option value="all">{{ $t("series.all") }}</option>
    </select>
  </label>
</template>

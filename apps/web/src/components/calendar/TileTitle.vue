<script setup lang="ts">
import type { Tile } from "./calendar-tiles";

defineProps<{ tile: Tile; write: boolean; strong?: boolean }>();
const emit = defineEmits<{ edit: [] }>();
</script>

<template>
  <RouterLink v-if="tile.event?.canOpen" :to="'/events/' + tile.id">{{
    tile.appointment.title
  }}</RouterLink>
  <button
    v-else-if="tile.canEdit && write"
    class="edit-single"
    @click="emit('edit')"
  >
    {{ tile.appointment.title }}
  </button>
  <strong v-else-if="strong">{{ tile.appointment.title }}</strong>
  <template v-else>{{ tile.appointment.title }}</template>
</template>

<style scoped>
a,
.edit-single {
  font-weight: 600;
  color: var(--text);
  text-decoration: none;
}
a:hover,
.edit-single:hover {
  text-decoration: underline;
}
.edit-single {
  border: 0;
  background: none;
  padding: 0;
  text-align: left;
  cursor: pointer;
}
</style>

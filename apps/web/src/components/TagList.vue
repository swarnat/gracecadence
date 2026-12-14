<script setup lang="ts">
import type { SongTag } from "../types";

defineProps<{ tags: SongTag[]; label: string }>();
</script>

<template>
  <ul v-if="tags.length" class="tag-list" :aria-label="label">
    <li v-for="tag in tags" :key="tag.id" class="gp-badge"># {{ tag.name }}</li>
  </ul>
</template>

<style scoped>
.tag-list {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  list-style: none;
  margin: 0;
  padding: 0;
}
</style>

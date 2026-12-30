<script setup lang="ts">
/** Badge with the number of requests that wait for an answer. */
defineProps<{ count: number }>();
</script>

<template>
  <span
    v-if="count"
    class="waiting-count"
    role="img"
    :aria-label="$t('nav.waiting', { count })"
    >{{ count }}</span
  >
</template>

<style scoped>
.waiting-count {
  box-sizing: border-box;
  min-width: var(--space-6);
  padding: 0 var(--space-2);
  margin-left: auto;
  border-radius: var(--radius-full);
  background: var(--warning-soft);
  color: var(--warning);
  font: var(--type-label);
  text-align: center;
}
</style>

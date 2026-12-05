<script setup lang="ts">
defineProps<{ error?: string; notice?: string; busy?: boolean }>();
</script>

<template>
  <p v-if="error" class="error" role="alert">{{ error }}</p>
  <p v-else-if="notice" class="notice" role="status">{{ notice }}</p>
  <q-linear-progress
    v-if="busy"
    indeterminate
    color="primary"
    :aria-label="$t('common.loading')"
  />
</template>

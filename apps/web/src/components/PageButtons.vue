<script setup lang="ts">
/** Moves between the pages of a list; hidden while there is only one. */
defineProps<{ page: number; hasMore: boolean; busy: boolean }>();
const emit = defineEmits<{ page: [page: number] }>();
</script>

<template>
  <div v-if="page > 1 || hasMore" class="actions">
    <q-btn
      flat
      no-caps
      :label="$t('common.previousPage')"
      :disable="busy || page === 1"
      @click="emit('page', page - 1)"
    />
    <span class="small" aria-live="polite">{{
      $t("common.page", { page })
    }}</span>
    <q-btn
      flat
      no-caps
      :label="$t('common.nextPage')"
      :disable="busy || !hasMore"
      @click="emit('page', page + 1)"
    />
  </div>
</template>

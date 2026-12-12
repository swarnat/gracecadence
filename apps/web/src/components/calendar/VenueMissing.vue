<script setup lang="ts">
defineProps<{ canAdd: boolean; campusId?: string }>();
</script>

<template>
  <p class="venue-missing">
    {{ $t("calendar.noVenue") }}
    <RouterLink
      v-if="canAdd"
      class="go-to"
      :to="{
        path: '/verwaltung',
        query: { bereich: 'orte', standort: campusId },
      }"
      :title="$t('calendar.addVenue')"
    >
      {{ $t("calendar.addVenue") }}
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="M5 12h14M13 6l6 6-6 6" />
      </svg>
    </RouterLink>
    <template v-else>{{ $t("calendar.askForVenue") }}</template>
  </p>
</template>

<style scoped>
.venue-missing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--warning-soft);
  color: var(--warning);
  font: var(--type-small);
}
.go-to {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--primary);
  font-weight: 600;
  text-decoration: none;
}
.go-to:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>

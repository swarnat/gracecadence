<script setup lang="ts">
import { formatPeriod } from "../../date";
import type { PublicEvent } from "../../types";
import { publicAreas } from "../../public-areas";

/** Published events, the next one first. */
defineProps<{
  events: PublicEvent[];
  /** Shows an event in a new tab, for lists on other websites. */
  newTab?: boolean;
}>();
</script>

<template>
  <ul class="events">
    <li v-for="event in events" :key="event.id">
      <span class="muted">{{
        formatPeriod(event.startsAt, event.endsAt)
      }}</span>
      <span>
        <RouterLink
          :to="publicAreas.events + '/' + event.id"
          :target="newTab ? '_blank' : undefined"
          >{{ event.title }}</RouterLink
        >
        <span v-if="event.canceled" class="pill ARCHIVED">{{
          $t("publicPages.events.canceled")
        }}</span>
      </span>
      <span>{{ event.venue.name }}</span>
    </li>
  </ul>
</template>

<style scoped>
.events {
  display: grid;
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: grid;
  gap: var(--space-1);
  overflow-wrap: anywhere;
}
.pill {
  margin-left: var(--space-2);
}
</style>

<script setup lang="ts">
import { eventGroupColors } from "../../event-group-colors";
import { berlinTime, dateTime } from "../../date";
import type { DisplayField } from "../../event-fields";
import EventFieldValues from "../EventFieldValues.vue";
import TileTitle from "./TileTitle.vue";
import type { Tile } from "./calendar-tiles";

defineProps<{
  tile: Tile;
  write: boolean;
  /** List rows show the date and the event data instead of the time. */
  list?: boolean;
  fields?: DisplayField[];
}>();
const emit = defineEmits<{ edit: [] }>();
</script>

<template>
  <article
    v-if="list"
    class="calendar-event list-event stack"
    :style="{
      '--event-color':
        tile.event && eventGroupColors[tile.event.eventGroup.color],
    }"
  >
    <div>
      <h3><TileTitle :tile="tile" :write="write" @edit="emit('edit')" /></h3>
      <p class="small muted">
        {{ dateTime(tile.appointment.startsAt) }} ·
        {{ tile.appointment.venue.name
        }}<template v-if="tile.event">
          · {{ tile.event.eventGroup.name }}</template
        >
      </p>
      <span v-if="tile.appointment.seriesId" class="small muted">{{
        $t(tile.appointment.detached ? "series.detached" : "series.label")
      }}</span>
    </div>
    <EventFieldValues v-if="tile.event" :fields="fields ?? []" />
  </article>
  <div
    v-else
    class="calendar-event"
    :style="{
      '--event-color':
        tile.event && eventGroupColors[tile.event.eventGroup.color],
    }"
  >
    <div class="small">
      <strong>{{ berlinTime(tile.appointment.startsAt) }}</strong> ·
      {{ tile.appointment.venue.name }}
    </div>
    <TileTitle :tile="tile" :write="write" strong @edit="emit('edit')" />
    <div v-if="tile.event" class="small muted">
      {{ tile.event.eventGroup.name }}
      <template v-if="tile.appointment.seriesId">
        ·
        <span>{{
          $t(tile.appointment.detached ? "series.detached" : "series.label")
        }}</span></template
      >
    </div>
  </div>
</template>

<style scoped>
.calendar-event {
  --event-color: var(--group-1);

  border-radius: var(--radius-md);
  border: 1px solid var(--primary-200);
  border-color: color-mix(in srgb, var(--event-color) 28%, var(--surface));
  background: var(--group-1-soft);
  background: color-mix(in srgb, var(--event-color) 10%, var(--surface));
  color: var(--text);
  padding: var(--space-2);
  margin-bottom: var(--space-1);
  overflow-wrap: anywhere;
}
.calendar-event > .small:first-child {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-2);
  font: var(--type-caption);
}
.calendar-event > .small:first-child::before {
  content: "";
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: var(--event-color);
}
.calendar-event > .small:first-child strong {
  color: var(--text);
}
.list-event {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  gap: var(--space-2);
}
</style>

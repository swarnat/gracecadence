<script setup lang="ts">
import { computed } from "vue";
import { eventGroupColors } from "../../event-group-colors";
import { berlinTime, dateTime } from "../../date";
import type { DisplayField } from "../../event-fields";
import EventFieldValues from "../EventFieldValues.vue";
import TileTitle from "./TileTitle.vue";
import { tileGroup, tilePlace, tileSeries, type Tile } from "./calendar-tiles";

const props = defineProps<{
  tile: Tile;
  write: boolean;
  /** List rows show the date and the event data instead of the time. */
  list?: boolean;
  fields?: DisplayField[];
}>();
const emit = defineEmits<{ edit: [] }>();
const group = computed(() => tileGroup(props.tile));
const place = computed(() => tilePlace(props.tile));
const series = computed(() => tileSeries(props.tile));
const color = computed(() =>
  props.tile.event
    ? eventGroupColors[props.tile.event.eventGroup.color]
    : undefined,
);
</script>

<template>
  <article
    v-if="list"
    class="calendar-event list-event stack"
    :class="{ meeting: tile.meeting }"
    :style="{ '--event-color': color }"
  >
    <div>
      <h3><TileTitle :tile="tile" :write="write" @edit="emit('edit')" /></h3>
      <p class="small muted">
        {{
          [dateTime(tile.appointment.startsAt), place, group]
            .filter(Boolean)
            .join(" · ")
        }}
      </p>
      <span v-if="series" class="small muted">{{ $t(series) }}</span>
    </div>
    <EventFieldValues v-if="tile.event" :fields="fields ?? []" />
  </article>
  <div
    v-else
    class="calendar-event"
    :class="{ meeting: tile.meeting }"
    :style="{ '--event-color': color }"
  >
    <div class="small">
      <strong>{{ berlinTime(tile.appointment.startsAt) }}</strong>
      <template v-if="place"> · {{ place }}</template>
    </div>
    <TileTitle :tile="tile" :write="write" strong @edit="emit('edit')" />
    <div v-if="group" class="small muted">
      {{ group }}
      <template v-if="series">
        · <span>{{ $t(series) }}</span></template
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

/* Meetings belong to no event group, so they have no group colour. */
.calendar-event.meeting {
  --event-color: var(--text-2);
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
  flex: none;
  color: var(--text);
}
.list-event {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  gap: var(--space-2);
}
</style>

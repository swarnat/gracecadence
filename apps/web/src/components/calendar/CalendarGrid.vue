<script setup lang="ts">
import { ref } from "vue";
import { berlinDay } from "../../date";
import CalendarTile from "./CalendarTile.vue";
import { tilesForDay, type Tile } from "./calendar-tiles";

defineProps<{
  days: string[];
  tiles: Tile[];
  month: boolean;
  anchor: string;
  write: boolean;
}>();
const emit = defineEmits<{
  edit: [tile: Tile, day: string];
  drop: [tile: Tile, day: string];
}>();
const weekday = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const drag = ref<Tile>();
const over = ref("");

function dragOver(event: DragEvent, day: string) {
  if (!drag.value) return;
  event.preventDefault();
  over.value = day;
}
function dragStart(event: DragEvent, tile: Tile) {
  drag.value = tile;
  event.dataTransfer?.setData("text/plain", tile.id);
}
function dragEnd() {
  drag.value = undefined;
  over.value = "";
}
function drop(day: string) {
  const tile = drag.value;
  dragEnd();
  if (tile) emit("drop", tile, day);
}
</script>

<template>
  <div class="calendar-grid" :class="{ 'month-grid': month }">
    <div v-for="key in weekday" :key="key" class="weekday">
      {{ $t("calendar.wd." + key) }}
    </div>
    <section
      v-for="(day, index) in days"
      :key="day"
      class="day"
      :data-date="day"
      :class="{
        today: day === berlinDay(),
        out: month && day.slice(0, 7) !== anchor.slice(0, 7),
        over: over === day,
      }"
      @dragover="dragOver($event, day)"
      @dragleave="over = ''"
      @drop.prevent="drop(day)"
    >
      <div class="day-heading">
        <span class="mobile-day"
          >{{ $t("calendar.wd." + weekday[index % 7]) }} </span>{{
          Number(day.slice(-2))
        }}
      </div>
      <CalendarTile
        v-for="tile in tilesForDay(tiles, day)"
        :key="tile.id"
        :tile="tile"
        :write="write"
        :class="{ draggable: write && tile.canEdit }"
        :draggable="write && tile.canEdit"
        @dragstart="dragStart($event, tile)"
        @dragend="dragEnd"
        @edit="emit('edit', tile, day)"
      />
    </section>
  </div>
</template>

<style scoped>
.calendar-grid {
  display: grid;

  /* Grid lines between the days, not a spacing value. */
  --grid-line: 1px;

  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: var(--grid-line);
  border: 1px solid var(--line);
  border-radius: var(--radius-xl);
  overflow: hidden;
  background: var(--surface-2);
}
.weekday {
  padding: var(--space-3) var(--space-3) var(--space-2);
  background: var(--surface);
  border-bottom: 1px solid var(--line);
  font: var(--type-table-head);
  color: var(--text-3);
}
.day {
  min-height: 150px;
  padding: var(--space-2);
  background: var(--surface);
  min-width: 0;
}
.month-grid .day {
  min-height: 120px;
}
.day-heading {
  font: var(--type-title-3);
  margin-bottom: var(--space-1);
}
.day.today {
  background: var(--primary-tint);
}
.day.today .day-heading {
  color: var(--primary-hover);
}
.day.out {
  background: var(--bg);
  color: var(--text-3);
}
.day.over {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}
.calendar-event.draggable {
  cursor: grab;
}
.mobile-day {
  display: none;
}
@media (max-width: 820px) {
  .calendar-grid {
    grid-template-columns: 1fr;
  }
  .weekday {
    display: none;
  }
  .mobile-day {
    display: inline;
    margin-inline-end: var(--space-1);
  }
  .day,
  .month-grid .day {
    min-height: auto;
  }
}
</style>

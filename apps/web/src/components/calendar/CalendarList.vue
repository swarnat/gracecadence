<script setup lang="ts">
import { berlinDay } from "../../date";
import type { DisplayField } from "../../event-fields";
import CalendarTile from "./CalendarTile.vue";
import type { Tile } from "./calendar-tiles";

defineProps<{
  tiles: Tile[];
  fields: Map<string, DisplayField[]>;
  busy: boolean;
  write: boolean;
}>();
const emit = defineEmits<{ edit: [tile: Tile, day: string] }>();
</script>

<template>
  <div class="stack" :aria-label="$t('calendar.list')">
    <p v-if="!busy && !tiles.length" class="muted">
      {{ $t("calendar.noAppointments") }}
    </p>
    <CalendarTile
      v-for="tile in tiles"
      :key="tile.id"
      :tile="tile"
      :write="write"
      list
      :fields="fields.get(tile.id) ?? []"
      @edit="emit('edit', tile, berlinDay(tile.appointment.startsAt))"
    />
  </div>
</template>

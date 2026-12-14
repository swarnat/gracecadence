<script setup lang="ts">
import { eventGroupColors } from "../../event-group-colors";
import { berlinDay } from "../../date";
import type { EventGroup } from "../../types";
import { shiftAnchor } from "./calendar-tiles";

defineProps<{ groups: EventGroup[]; title: string }>();
const anchor = defineModel<string>("anchor", { required: true });
const month = defineModel<boolean>("month", { required: true });
const listMode = defineModel<boolean>("listMode", { required: true });
const filter = defineModel<string>("filter", { required: true });
const visibleGroups = defineModel<string[]>("visibleGroups", {
  required: true,
});
const showAppointments = defineModel<boolean>("showAppointments", {
  required: true,
});

/** Colour marker of an event group; decorative, hidden from screen readers. */
const dot = "●";

function navigate(direction: number) {
  anchor.value = shiftAnchor(anchor.value, month.value, direction);
}
</script>

<template>
  <div class="toolbar">
    <div class="actions">
      <q-btn
        outline
        color="primary"
        :aria-label="$t('calendar.previous')"
        label="‹"
        @click="navigate(-1)"
      />
      <q-btn
        outline
        color="primary"
        :aria-label="$t('calendar.next')"
        label="›"
        @click="navigate(1)"
      />
      <q-btn
        flat
        no-caps
        :label="$t('calendar.today')"
        @click="anchor = berlinDay()"
      />
      <h2 class="period">{{ title }}</h2>
    </div>
    <div class="actions">
      <q-btn-toggle
        v-model="month"
        class="segmented-control"
        unelevated
        no-caps
        toggle-color="primary"
        :options="[
          { label: $t('calendar.week'), value: false },
          { label: $t('calendar.month'), value: true },
        ]"
      />
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('calendar.listView')"
        :aria-pressed="listMode"
        @click="listMode = !listMode"
      />
      <select
        v-model="filter"
        class="filter"
        :aria-label="$t('calendar.filter')"
      >
        <option value="">{{ $t("calendar.allGroups") }}</option>
        <option v-for="group in groups" :key="group.id" :value="group.id">
          {{ group.name }}
        </option>
      </select>
    </div>
  </div>
  <details v-if="!filter || groups.length">
    <summary>{{ $t("calendar.selection") }}</summary>
    <div class="actions">
      <template v-for="group in groups" :key="group.id">
        <div v-if="!filter || filter === group.id" class="actions">
          <label v-if="!filter" class="check">
            <input v-model="visibleGroups" type="checkbox" :value="group.id" />
            <span
              :style="{ color: eventGroupColors[group.color] }"
              aria-hidden="true"
              >{{ dot }}</span
            >
            {{ group.name }}
          </label>
          <RouterLink
            :to="'/eventgruppen/' + group.id"
            :aria-label="$t('calendar.overviewFor', { name: group.name })"
          >
            {{ filter ? group.name : $t("calendar.overview") }}
          </RouterLink>
        </div>
      </template>
      <label v-if="!filter" class="check">
        <input v-model="showAppointments" type="checkbox" />
        {{ $t("calendar.appointments") }}
      </label>
    </div>
  </details>
</template>

<style scoped>
.filter {
  width: auto;
  max-width: 100%;
}
</style>

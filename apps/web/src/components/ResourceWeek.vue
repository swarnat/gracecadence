<script setup lang="ts">
import {
  addDays,
  berlinDay,
  berlinMidnight,
  berlinTime,
  formatWeekday,
} from "../date";
import type { BookingView } from "../types";
import BookingOccasion from "./BookingOccasion.vue";

const props = defineProps<{ days: string[]; bookings: BookingView[] }>();
const emit = defineEmits<{ changed: [] }>();

function bookingsOn(date: string) {
  const start = berlinMidnight(date);
  const end = berlinMidnight(addDays(date, 1));
  return props.bookings.filter(
    (entry) => entry.startsAt < end && entry.endsAt > start,
  );
}
/** Start and end on this day; bookings across midnight show the day bounds. */
function timeOn(entry: BookingView, date: string) {
  const start =
    berlinDay(entry.startsAt) < date ? "00:00" : berlinTime(entry.startsAt);
  const end =
    berlinDay(entry.endsAt) > date ? "24:00" : berlinTime(entry.endsAt);
  return start + " – " + end;
}
</script>

<template>
  <div class="resource-week">
    <section
      v-for="date in days"
      :key="date"
      class="resource-day"
      :class="{ 'resource-day--empty': !bookingsOn(date).length }"
    >
      <h3>{{ formatWeekday(date) }}</h3>
      <div
        v-for="entry in bookingsOn(date)"
        :key="entry.id"
        class="resource-booking stack"
      >
        <span>{{ timeOn(entry, date) }}</span>
        <BookingOccasion :booking="entry" @saved="emit('changed')" />
        <span
          :class="[
            'pill',
            entry.status === 'CONFIRMED' ? 'ACCEPTED' : 'REQUESTED',
          ]"
          >{{ $t("resources." + entry.status) }}</span
        >
      </div>
    </section>
  </div>
</template>

<style scoped>
.resource-booking {
  border-top: 1px solid var(--line);
  padding-top: var(--space-2);
}
.resource-week {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
}
.resource-day {
  min-width: 0;
  padding: var(--space-2);
  overflow-wrap: anywhere;
}
.resource-day + .resource-day {
  border-inline-start: 1px solid var(--line);
}
@media (max-width: 820px) {
  .resource-week {
    display: block;
  }
  .resource-day + .resource-day {
    border-inline-start: 0;
  }
  .resource-day--empty {
    display: none;
  }
}
</style>

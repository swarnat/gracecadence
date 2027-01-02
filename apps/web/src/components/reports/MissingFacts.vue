<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import { berlinDay, formatDay } from "../../date";
import { offersWithoutAttendance } from "../../missing-attendance";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { MissingFacts, OfferGroup } from "../../types";
import Feedback from "../Feedback.vue";

const session = useSession();
const { run, busy, error } = useTask();
const events = ref<MissingFacts>();
const offers = ref<OfferGroup[]>([]);

void run(async () => {
  const [missing, groups] = await Promise.all([
    session.hasAny(["event.data.edit", "settings.manage"])
      ? result(api.GET("/api/event-data/missing-facts"))
      : { entries: [], hasMore: false },
    session.has("registration.manage")
      ? result(api.GET("/api/offers", { params: { query: {} } }))
      : [],
  ]);
  events.value = missing;
  offers.value = offersWithoutAttendance(groups, berlinDay());
});
</script>

<template>
  <section class="panel stack no-print" :aria-label="$t('facts.missing.title')">
    <h2>{{ $t("facts.missing.title") }}</h2>
    <Feedback :busy="busy" :error="error" />
    <template v-if="events">
      <p v-if="!events.entries.length && !offers.length" class="muted">
        {{ $t("facts.missing.none") }}
      </p>
      <p v-else class="muted">{{ $t("facts.missing.summary") }}</p>
      <ul v-if="events.entries.length || offers.length">
        <li v-for="event in events.entries" :key="event.id" class="toolbar">
          <span
            >{{ event.title }}, {{ formatDay(berlinDay(event.startsAt)) }}:
            {{ event.labels.join(", ") }}</span
          >
          <RouterLink
            :to="{
              path: '/events/' + event.id,
              query: { zusatzinfos: 'bearbeiten' },
            }"
            :aria-label="$t('facts.missing.fill') + ': ' + event.title"
            >{{ $t("facts.missing.fill") }}</RouterLink
          >
        </li>
        <li v-for="group in offers" :key="group.id" class="toolbar">
          <span
            >{{ group.name
            }}<template v-if="group.offer"
              >, {{ formatDay(group.offer.startsOn) }}</template
            >: {{ $t("facts.missing.offer") }}</span
          >
          <RouterLink
            :to="'/angebote/' + group.id"
            :aria-label="$t('facts.missing.fill') + ': ' + group.name"
            >{{ $t("facts.missing.fill") }}</RouterLink
          >
        </li>
      </ul>
      <p v-if="events.hasMore" class="muted">{{ $t("facts.missing.more") }}</p>
    </template>
  </section>
</template>

<style scoped>
ul {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>

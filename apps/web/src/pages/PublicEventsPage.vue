<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PublicEventList from "../components/public/PublicEventList.vue";
import PublicLink from "../components/public/PublicLink.vue";
import { publicCalendarUrl } from "../public-areas";
import { useLatest } from "../latest";
import { useTask } from "../task";
import type { PublicCampus, PublicEvent } from "../types";

const { run, error, busy } = useTask();
const events = ref<PublicEvent[]>();
const campusId = ref("");
const campuses = ref<PublicCampus[]>([]);
/** The list is limited, so each campus gets its own next events. */
const latest = useLatest((signal, chosen: string) =>
  result(
    api.GET("/api/public/events", {
      params: { query: { campusId: chosen || undefined } },
      signal,
    }),
  ),
);
async function load() {
  events.value = (await latest.run(campusId.value)) ?? events.value;
}
void run(async () => {
  campuses.value = await result(api.GET("/api/public/events/campuses"));
  await load();
});
watch(campusId, () => void run(load));
</script>

<template>
  <div class="stack">
    <h1>{{ $t("publicPages.events.title") }}</h1>
    <Feedback :error="error" :busy="busy" />
    <label v-if="campuses.length > 1" class="field"
      >{{ $t("publicPages.events.campus") }}
      <select v-model="campusId">
        <option value="">{{ $t("publicPages.events.allCampuses") }}</option>
        <option v-for="{ id, name } in campuses" :key="id" :value="id">
          {{ name }}
        </option>
      </select>
    </label>
    <p v-if="events && !events.length" class="panel muted">
      {{ $t("publicPages.events.empty") }}
    </p>
    <template v-if="events?.length">
      <section class="panel" :aria-label="$t('publicPages.events.title')">
        <PublicEventList :events="events" />
      </section>
      <section class="panel stack">
        <h2>{{ $t("publicPages.events.subscribe") }}</h2>
        <p class="muted">{{ $t("publicPages.events.subscribeHint") }}</p>
        <PublicLink :href="publicCalendarUrl(campusId)" />
      </section>
    </template>
  </div>
</template>

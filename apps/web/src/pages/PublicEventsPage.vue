<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import SelectFilter from "../components/SelectFilter.vue";
import PublicEventList from "../components/public/PublicEventList.vue";
import PublicLink from "../components/public/PublicLink.vue";
import { useRoute } from "vue-router";
import { useLatest } from "../latest";
import { publicCalendarUrl, queryValue } from "../public-areas";
import { useTask } from "../task";
import type { PublicCampus, PublicEvent } from "../types";

/** Embedded, another website shows the list and may fix the campus. */
const props = defineProps<{ embedded?: boolean }>();
const { run, error, busy } = useTask();
const fixedCampus = props.embedded ? queryValue(useRoute().query.standort) : "";
const events = ref<PublicEvent[]>();
const campusId = ref(fixedCampus);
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
  <div class="stack" :class="{ embedded }">
    <h1 v-if="!embedded">{{ $t("publicPages.events.title") }}</h1>
    <Feedback :error="error" :busy="busy" />
    <SelectFilter
      v-if="!fixedCampus"
      v-model="campusId"
      :label="$t('publicPages.events.campus')"
      :all="$t('publicPages.events.allCampuses')"
      :choices="campuses"
    />
    <p v-if="events && !events.length" class="panel muted">
      {{ $t("publicPages.events.empty") }}
    </p>
    <template v-if="events?.length">
      <section class="panel" :aria-label="$t('publicPages.events.title')">
        <PublicEventList :events="events" :new-tab="embedded" />
      </section>
      <section v-if="!embedded" class="panel stack">
        <h2>{{ $t("publicPages.events.subscribe") }}</h2>
        <p class="muted">{{ $t("publicPages.events.subscribeHint") }}</p>
        <PublicLink :href="publicCalendarUrl(campusId)" />
      </section>
    </template>
  </div>
</template>

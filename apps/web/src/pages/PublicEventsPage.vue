<script setup lang="ts">
import { computed, ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import SelectFilter from "../components/SelectFilter.vue";
import PublicEventList from "../components/public/PublicEventList.vue";
import PublicLink from "../components/public/PublicLink.vue";
import { useRoute } from "vue-router";
import { publicCalendarUrl, queryValue } from "../public-areas";
import { useTask } from "../task";
import type { PublicEvent } from "../types";
import { uniqueNamed } from "../unique";

/** Embedded, another website shows the list and may fix the campus. */
const props = defineProps<{ embedded?: boolean }>();
const { run, error, busy } = useTask();
const fixedCampus = props.embedded ? queryValue(useRoute().query.standort) : "";
const events = ref<PublicEvent[]>();
const campusId = ref(fixedCampus);
const campuses = computed(() =>
  uniqueNamed(events.value?.map(({ campus }) => campus) ?? []),
);
const shown = computed(
  () =>
    events.value?.filter(
      ({ campus }) => !campusId.value || campus.id === campusId.value,
    ) ?? [],
);
void run(async () => {
  events.value = await result(api.GET("/api/public/events"));
});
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
    <p v-if="events && !shown.length" class="panel muted">
      {{ $t("publicPages.events.empty") }}
    </p>
    <template v-if="shown.length">
      <section class="panel" :aria-label="$t('publicPages.events.title')">
        <PublicEventList :events="shown" :new-tab="embedded" />
      </section>
      <section v-if="!embedded" class="panel stack">
        <h2>{{ $t("publicPages.events.subscribe") }}</h2>
        <p class="muted">{{ $t("publicPages.events.subscribeHint") }}</p>
        <PublicLink :href="publicCalendarUrl(campusId)" />
      </section>
    </template>
  </div>
</template>

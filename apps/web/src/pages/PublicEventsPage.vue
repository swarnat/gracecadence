<script setup lang="ts">
import { computed, ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import SelectFilter from "../components/SelectFilter.vue";
import PublicEventList from "../components/public/PublicEventList.vue";
import PublicLink from "../components/public/PublicLink.vue";
import { publicCalendarUrl } from "../public-areas";
import { useTask } from "../task";
import type { PublicEvent } from "../types";
import { uniqueNamed } from "../unique";

const { run, error, busy } = useTask();
const events = ref<PublicEvent[]>();
const campusId = ref("");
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
  <div class="stack">
    <h1>{{ $t("publicPages.events.title") }}</h1>
    <Feedback :error="error" :busy="busy" />
    <SelectFilter
      v-model="campusId"
      :label="$t('publicPages.events.campus')"
      :all="$t('publicPages.events.allCampuses')"
      :choices="campuses"
    />
    <p v-if="events && !events.length" class="panel muted">
      {{ $t("publicPages.events.empty") }}
    </p>
    <template v-if="shown.length">
      <section class="panel" :aria-label="$t('publicPages.events.title')">
        <PublicEventList :events="shown" />
      </section>
      <section class="panel stack">
        <h2>{{ $t("publicPages.events.subscribe") }}</h2>
        <p class="muted">{{ $t("publicPages.events.subscribeHint") }}</p>
        <PublicLink :href="publicCalendarUrl(campusId)" />
      </section>
    </template>
  </div>
</template>

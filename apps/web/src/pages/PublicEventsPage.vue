<script setup lang="ts">
import { computed, ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PublicEventList from "../components/public/PublicEventList.vue";
import PublicLink from "../components/public/PublicLink.vue";
import { publicCalendarUrl } from "../public-areas";
import { useTask } from "../task";
import type { PublicEvent } from "../types";

const { run, error, busy } = useTask();
const events = ref<PublicEvent[]>();
const campusId = ref("");
const campuses = computed(() => [
  ...new Map(
    events.value?.map(({ campus }) => [campus.id, campus.name]),
  ).entries(),
]);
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
    <label v-if="campuses.length > 1" class="field"
      >{{ $t("publicPages.events.campus") }}
      <select v-model="campusId">
        <option value="">{{ $t("publicPages.events.allCampuses") }}</option>
        <option v-for="[id, name] in campuses" :key="id" :value="id">
          {{ name }}
        </option>
      </select>
    </label>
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

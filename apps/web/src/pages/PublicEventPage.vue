<script setup lang="ts">
import { ref } from "vue";
import { useRoute } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PublicEventFacts from "../components/public/PublicEventFacts.vue";
import { publicAreas } from "../public-areas";
import { useTask } from "../task";
import type { PublicEvent } from "../types";

const id = String(useRoute().params.id);
const { run, error, busy } = useTask();
const event = ref<PublicEvent>();
void run(async () => {
  event.value = await result(
    api.GET("/api/public/events/{id}", { params: { path: { id } } }),
  );
});
</script>

<template>
  <div class="stack">
    <RouterLink :to="publicAreas.events">{{
      $t("publicPages.events.all")
    }}</RouterLink>
    <Feedback :error="error" :busy="busy" />
    <template v-if="event">
      <h1>{{ event.title }}</h1>
      <section class="panel stack" :aria-label="event.title">
        <p v-if="event.canceled">
          <span class="pill ARCHIVED">{{
            $t("publicPages.events.canceled")
          }}</span>
        </p>
        <p v-if="event.description" class="description">
          {{ event.description }}
        </p>
        <PublicEventFacts :event="event" />
        <a
          v-if="!event.canceled"
          :href="'/api/public/events/' + id + '/calendar.ics'"
          >{{ $t("publicPages.events.download") }}</a
        >
      </section>
    </template>
  </div>
</template>

<style scoped>
.description {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>

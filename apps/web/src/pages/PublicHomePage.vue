<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PublicEventList from "../components/public/PublicEventList.vue";
import { publicAreas, publicGroup } from "../public-areas";
import { usePublicFrame } from "../public-frame";
import { useTask } from "../task";
import type { PublicEvent } from "../types";

/** Entries per area; the page of the area shows all. */
const shown = 5;
const frame = usePublicFrame();
const { run, busy, error } = useTask();
const events = ref<PublicEvent[]>([]);
/** Offers first, then groups. */
const offers = ref<{ name: string; to: string }[]>([]);
const areas = computed(() => new Set(frame.value?.areas));
watch(
  areas,
  (areas) =>
    run(async () => {
      // One more tells whether there are others.
      const params = { query: { limit: shown + 1 } };
      const [listed, offered, groups] = await Promise.all([
        areas.has("events")
          ? result(
              api.GET("/api/public/events", {
                params: { query: { limit: shown } },
              }),
            )
          : [],
        areas.has("offers")
          ? result(api.GET("/api/public/offers", { params }))
          : [],
        areas.has("offers")
          ? result(api.GET("/api/public/groups", { params }))
          : [],
      ]);
      events.value = listed;
      offers.value = [
        ...offered.map(({ id, name }) => ({
          name,
          to: publicAreas.offers + "/" + id,
        })),
        ...groups.map(({ id, name }) => ({ name, to: publicGroup(id) })),
      ];
    }),
  { immediate: true },
);
</script>

<template>
  <div class="stack">
    <h1>{{ $t("publicPages.welcome") }}</h1>
    <Feedback :busy="busy" :error="error" />
    <p v-if="frame && !areas.size" class="panel muted">
      {{ $t("publicPages.empty") }}
    </p>
    <section v-if="events.length" class="panel stack">
      <h2>{{ $t("publicPages.areas.events") }}</h2>
      <PublicEventList :events="events" />
      <RouterLink :to="publicAreas.events">{{
        $t("publicPages.events.all")
      }}</RouterLink>
    </section>
    <section v-if="offers.length" class="panel stack">
      <h2>{{ $t("publicPages.areas.offers") }}</h2>
      <RouterLink
        v-for="offer in offers.slice(0, shown)"
        :key="offer.to"
        :to="offer.to"
        >{{ offer.name }}</RouterLink
      >
      <RouterLink v-if="offers.length > shown" :to="publicAreas.offers">{{
        $t("offers.public.all")
      }}</RouterLink>
    </section>
    <template v-for="area in ['newsletters', 'contact'] as const" :key="area">
      <section v-if="areas.has(area)" class="panel stack">
        <h2>
          <RouterLink :to="publicAreas[area]">{{
            $t("publicPages.areas." + area)
          }}</RouterLink>
        </h2>
        <p>{{ $t(`publicPages.${area}Hint`) }}</p>
      </section>
    </template>
  </div>
</template>

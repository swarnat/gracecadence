<script setup lang="ts">
import { computed, ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import OfferFacts from "../components/OfferFacts.vue";
import PublicGroupFacts from "../components/public/PublicGroupFacts.vue";
import PublicImage from "../components/public/PublicImage.vue";
import SelectFilter from "../components/SelectFilter.vue";
import { publicAreas, publicGroup } from "../public-areas";
import { useTask } from "../task";
import type { PublicGroup, PublicOffer } from "../types";
import { uniqueNamed } from "../unique";

const { run, error, busy } = useTask();
const offers = ref<PublicOffer[]>([]);
const groups = ref<PublicGroup[]>([]);
const loaded = ref(false);
const campusId = ref("");
const type = ref("");
/** Offers come first, because their registration ends. */
const entries = computed(() => [
  ...offers.value.map((offer) => ({
    ...offer,
    to: publicAreas.offers + "/" + offer.id,
    offer,
    group: undefined,
  })),
  ...groups.value.map((group) => ({
    ...group,
    to: publicGroup(group.id),
    offer: undefined,
    group,
  })),
]);
const campuses = computed(() =>
  uniqueNamed(entries.value.map(({ campus }) => campus)),
);
const types = computed(() =>
  uniqueNamed(entries.value.map(({ type }) => ({ id: type, name: type }))),
);
const shown = computed(() =>
  entries.value.filter(
    (entry) =>
      (!campusId.value || entry.campus?.id === campusId.value) &&
      (!type.value || entry.type === type.value),
  ),
);
void run(async () => {
  [offers.value, groups.value] = await Promise.all([
    result(api.GET("/api/public/offers")),
    result(api.GET("/api/public/groups")),
  ]);
  loaded.value = true;
});
</script>

<template>
  <div class="stack">
    <h1>{{ $t("offers.public.title") }}</h1>
    <Feedback :error="error" :busy="busy" />
    <div v-if="campuses.length > 1 || types.length > 1" class="fields">
      <SelectFilter
        v-model="campusId"
        :label="$t('publicPages.events.campus')"
        :all="$t('publicPages.events.allCampuses')"
        :choices="campuses"
      />
      <SelectFilter
        v-model="type"
        :label="$t('publicPages.groups.type')"
        :all="$t('publicPages.groups.allTypes')"
        :choices="types"
      />
    </div>
    <p v-if="loaded && !shown.length" class="panel muted">
      {{ $t("offers.public.empty") }}
    </p>
    <section
      v-for="entry in shown"
      :key="entry.id"
      class="panel stack"
      :aria-label="entry.name"
    >
      <div>
        <h2>
          <RouterLink :to="entry.to">{{ entry.name }}</RouterLink>
        </h2>
        <p class="muted">{{ entry.type }}</p>
      </div>
      <PublicImage v-if="entry.image" :image="entry.image" />
      <OfferFacts v-if="entry.offer" :offer="entry.offer" />
      <PublicGroupFacts v-else-if="entry.group" :group="entry.group" />
    </section>
  </div>
</template>

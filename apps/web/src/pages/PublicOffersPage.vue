<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import OfferFacts from "../components/OfferFacts.vue";
import { useTask } from "../task";
import type { PublicOffer } from "../types";

const { run, error, busy } = useTask();
const offers = ref<PublicOffer[]>();
void run(async () => {
  offers.value = await result(api.GET("/api/public/offers"));
});
</script>

<template>
  <div class="stack">
    <h1>{{ $t("offers.public.title") }}</h1>
    <Feedback :error="error" :busy="busy" />
    <p v-if="offers && !offers.length" class="panel muted">
      {{ $t("offers.public.empty") }}
    </p>
    <section
      v-for="offer in offers"
      :key="offer.id"
      class="panel stack"
      :aria-label="offer.name"
    >
      <div>
        <h2>
          <RouterLink :to="'/oeffentlich/angebote/' + offer.id">{{
            offer.name
          }}</RouterLink>
        </h2>
        <p class="muted">{{ offer.type }}</p>
      </div>
      <OfferFacts :offer="offer" />
    </section>
  </div>
</template>

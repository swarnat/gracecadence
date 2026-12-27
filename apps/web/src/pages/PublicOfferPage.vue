<script setup lang="ts">
import { ref } from "vue";
import { useRoute } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import OfferFacts from "../components/OfferFacts.vue";
import { useTask } from "../task";
import type { PublicOffer } from "../types";

const route = useRoute();
const { run, error, busy } = useTask();
const offer = ref<PublicOffer>();
void run(async () => {
  offer.value = await result(
    api.GET("/api/public/offers/{id}", {
      params: { path: { id: String(route.params.id) } },
    }),
  );
});
</script>

<template>
  <div class="stack">
    <RouterLink to="/oeffentlich/angebote">{{
      $t("offers.public.all")
    }}</RouterLink>
    <Feedback :error="error" :busy="busy" />
    <template v-if="offer">
      <div>
        <h1>{{ offer.name }}</h1>
        <p class="muted">{{ offer.type }}</p>
      </div>
      <section class="panel stack" :aria-label="$t('offers.overview')">
        <p v-if="offer.description" class="description">
          {{ offer.description }}
        </p>
        <OfferFacts :offer="offer" />
        <template v-if="offer.open">
          <q-btn
            color="primary"
            no-caps
            to="/anmeldungen"
            :label="$t('offers.public.register')"
          />
          <p class="muted">{{ $t("offers.public.registerHint") }}</p>
        </template>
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

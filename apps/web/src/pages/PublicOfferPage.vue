<script setup lang="ts">
import { ref } from "vue";
import { useRoute } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import GuestRegistrationForm from "../components/GuestRegistrationForm.vue";
import OfferFacts from "../components/OfferFacts.vue";
import PublicContactLink from "../components/public/PublicContactLink.vue";
import PublicImage from "../components/public/PublicImage.vue";
import { useTask } from "../task";
import type { PublicOfferDetails, StaffGuestInput } from "../types";

const route = useRoute();
const { run, error, busy } = useTask();
const offer = ref<PublicOfferDetails>();
const registering = ref(false);
/** Where the link to confirm was sent. */
const sentTo = ref("");
void run(async () => {
  offer.value = await result(
    api.GET("/api/public/offers/{id}", {
      params: { path: { id: String(route.params.id) } },
    }),
  );
});

async function send(
  { contact: { email, ...contact }, ...input }: StaffGuestInput,
  website: string,
) {
  // The form requires the address here.
  const address = email ?? "";
  await result(
    api.POST("/api/public/offers/{id}/registrations", {
      params: { path: { id: String(route.params.id) } },
      body: { ...input, website, contact: { ...contact, email: address } },
    }),
  );
  sentTo.value = address;
  registering.value = false;
}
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
        <PublicImage v-if="offer.image" :image="offer.image" />
        <p v-if="offer.description" class="description">
          {{ offer.description }}
        </p>
        <OfferFacts :offer="offer" />
        <div v-if="offer.open && !registering && !sentTo" class="actions">
          <q-btn
            outline
            color="primary"
            no-caps
            to="/anmeldungen"
            :label="$t('offers.public.register')"
          />
          <q-btn
            color="primary"
            no-caps
            :label="$t('guest.open')"
            @click="registering = true"
          />
        </div>
        <PublicContactLink :contact="offer.contact" />
      </section>
      <GuestRegistrationForm
        v-if="registering"
        class="panel"
        :aria-label="$t('guest.title')"
        :questions="offer"
        :send="send"
        @cancel="registering = false"
      >
        <h2>{{ $t("guest.title") }}</h2>
      </GuestRegistrationForm>
      <section
        v-if="sentTo"
        class="panel stack"
        role="status"
        :aria-label="$t('guest.sentTitle')"
      >
        <h2>{{ $t("guest.sentTitle") }}</h2>
        <p>{{ $t("guest.sent", { email: sentTo }) }}</p>
        <p class="muted">{{ $t("guest.sentHint") }}</p>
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

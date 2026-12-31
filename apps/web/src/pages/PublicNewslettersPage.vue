<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import FormActions from "../components/FormActions.vue";
import HoneypotField from "../components/HoneypotField.vue";
import { useTask } from "../task";
import type { PublicNewsletters } from "../types";

const { run, busy, error } = useTask();
const offer = ref<PublicNewsletters>();
const newsletterId = ref("");
const email = ref("");
const agreed = ref(false);
const website = ref("");
const requested = ref(false);
void run(async () => {
  offer.value = await result(api.GET("/api/public/newsletters"));
  newsletterId.value = offer.value.newsletters[0]?.id ?? "";
});
const request = () =>
  run(async () => {
    await result(
      api.POST("/api/public/newsletters/subscriptions", {
        body: {
          newsletterId: newsletterId.value,
          email: email.value,
          consent: true,
          website: website.value,
        },
      }),
    );
    requested.value = true;
  });
</script>

<template>
  <div class="stack">
    <h1>
      {{
        offer?.parish
          ? $t("newsletters.publicTitleFor", { parish: offer.parish })
          : $t("newsletters.publicTitle")
      }}
    </h1>
    <section v-if="requested" class="panel stack" role="status">
      <h2>{{ $t("newsletters.requestedTitle") }}</h2>
      <p>{{ $t("newsletters.requested") }}</p>
    </section>
    <template v-else>
      <Feedback :busy="busy" :error="error" />
      <p v-if="offer && !offer.newsletters.length" class="panel">
        {{ $t("newsletters.publicEmpty") }}
      </p>
      <form v-else-if="offer" class="panel stack" @submit.prevent="request">
        <fieldset class="choices">
          <legend>{{ $t("newsletters.title") }}</legend>
          <div v-for="newsletter in offer.newsletters" :key="newsletter.id">
            <label class="check">
              <input
                v-model="newsletterId"
                type="radio"
                name="newsletter"
                :value="newsletter.id"
              />
              {{ newsletter.name }}
            </label>
            <p v-if="newsletter.description" class="small muted">
              {{ newsletter.description }}
            </p>
          </div>
        </fieldset>
        <label class="field"
          >{{ $t("newsletters.email") }}
          <input v-model="email" type="email" autocomplete="email" required
        /></label>
        <HoneypotField v-model="website" />
        <label class="check"
          ><input v-model="agreed" type="checkbox" required />
          {{ $t("newsletters.consent") }}</label
        >
        <FormActions :label="$t('newsletters.subscribe')" :busy="busy" />
      </form>
    </template>
  </div>
</template>

<style scoped>
.choices {
  border: 0;
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
}
</style>

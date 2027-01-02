<script setup lang="ts">
import { ref } from "vue";
import { useRoute } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import ContactFields from "../components/followups/ContactFields.vue";
import FormActions from "../components/FormActions.vue";
import HoneypotField from "../components/HoneypotField.vue";
import { blankContact, contactInput } from "../contact-draft";
import { useTask } from "../task";
import type { PublicContactForm } from "../types";

const { run, busy, error } = useTask();
const form = ref<PublicContactForm>();
const draft = ref(blankContact());
/** The request is about this group or offer, if there is one. */
const { gruppe } = useRoute().query;
const groupId = typeof gruppe === "string" ? gruppe : undefined;
const agreed = ref(false);
const website = ref("");
const sent = ref(false);
void run(async () => {
  form.value = await result(
    api.GET("/api/public/contact", { params: { query: { groupId } } }),
  );
});
const send = () =>
  run(async () => {
    await result(
      api.POST("/api/public/contact", {
        body: {
          ...contactInput(draft.value),
          consent: true,
          website: website.value,
          groupId,
        },
      }),
    );
    sent.value = true;
  });
</script>

<template>
  <div class="stack">
    <h1>
      {{
        form?.parish
          ? $t("contact.titleFor", { parish: form.parish })
          : $t("contact.title")
      }}
    </h1>
    <section v-if="sent" class="panel stack" role="status">
      <h2>{{ $t("contact.sentTitle") }}</h2>
      <p>{{ $t("contact.sent") }}</p>
    </section>
    <template v-else>
      <Feedback :busy="busy" :error="error" />
      <p v-if="form && !form.enabled" class="panel">
        {{ $t("contact.closed") }}
      </p>
      <form v-else-if="form" class="panel stack" @submit.prevent="send">
        <p v-if="form.group">
          {{ $t("contact.about", { group: form.group }) }}
        </p>
        <p v-if="form.intro" class="intro">{{ form.intro }}</p>
        <ContactFields v-model="draft" :form="form" />
        <HoneypotField v-model="website" />
        <label class="check"
          ><input v-model="agreed" type="checkbox" required />
          {{ form.consent }}</label
        >
        <FormActions :label="$t('contact.submit')" :busy="busy" />
      </form>
    </template>
  </div>
</template>

<style scoped>
.intro {
  overflow-wrap: anywhere;
  white-space: pre-line;
}
</style>

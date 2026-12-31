<script setup lang="ts">
import { computed, ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import { useTask } from "../task";
import type { NewsletterSubscription } from "../types";

/** Confirms or ends the subscription of a mailed link. */
const body = {
  token: new URLSearchParams(location.hash.slice(1)).get("token") ?? "",
};
const { run, busy, error } = useTask();
const subscription = ref<NewsletterSubscription>();
/** What the person did on this page. */
const done = ref<"confirmed" | "unsubscribed">();
const name = computed(() => subscription.value?.newsletter ?? "");
const confirmed = computed(() => subscription.value?.confirmed);

void run(async () => {
  subscription.value = await result(
    api.POST("/api/newsletter-link/preview", { body }),
  );
});
const accept = () =>
  run(async () => {
    await result(api.POST("/api/newsletter-link/confirm", { body }));
    done.value = "confirmed";
  });
const end = () =>
  run(async () => {
    await result(api.POST("/api/newsletter-link/end", { body }));
    done.value = "unsubscribed";
  });
</script>

<template>
  <div class="stack">
    <h1>
      {{
        $t(confirmed ? "newsletters.manageTitle" : "newsletters.confirmTitle")
      }}
    </h1>
    <Feedback :busy="busy" :error="error" />
    <p v-if="error && !subscription" class="muted">
      {{ $t("newsletters.unknownLink") }}
    </p>
    <p v-if="done" class="panel" role="status">
      {{ $t("newsletters." + done, { name }) }}
    </p>
    <section v-else-if="subscription" class="panel stack">
      <p>
        {{
          $t(confirmed ? "newsletters.manageText" : "newsletters.confirmText", {
            name,
          })
        }}
      </p>
      <div class="actions">
        <q-btn
          no-caps
          color="primary"
          :label="
            $t(confirmed ? 'newsletters.unsubscribe' : 'newsletters.confirm')
          "
          :disable="busy"
          @click="confirmed ? end() : accept()"
        />
      </div>
    </section>
  </div>
</template>

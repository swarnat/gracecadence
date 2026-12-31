<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { OwnNewsletter } from "../../types";
import Feedback from "../Feedback.vue";

/** The newsletters that the signed-in person gets or could get. */
const session = useSession();
const { run, busy, error, notice } = useTask();
const newsletters = ref<OwnNewsletter[]>([]);
async function load() {
  newsletters.value = await result(api.GET("/api/newsletters/mine"));
}
void run(load);
const change = ({ id, subscribed }: OwnNewsletter) =>
  run(async () => {
    const path = "/api/newsletters/{id}/subscription";
    const params = { path: { id } };
    try {
      await result(
        subscribed ? api.PUT(path, { params }) : api.DELETE(path, { params }),
      );
    } finally {
      await load();
    }
  }, "common.saved");
</script>

<template>
  <section
    v-if="newsletters.length || error"
    class="panel stack"
    aria-labelledby="own-newsletters"
  >
    <h2 id="own-newsletters">{{ $t("newsletters.own") }}</h2>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <div v-for="newsletter in newsletters" :key="newsletter.id">
      <label class="check">
        <input
          v-model="newsletter.subscribed"
          type="checkbox"
          :disabled="session.readOnly || busy"
          @change="change(newsletter)"
        />
        {{ newsletter.name }}
      </label>
      <p v-if="newsletter.description" class="small muted">
        {{ newsletter.description }}
      </p>
    </div>
    <p class="small muted">{{ $t("newsletters.ownHint") }}</p>
  </section>
</template>

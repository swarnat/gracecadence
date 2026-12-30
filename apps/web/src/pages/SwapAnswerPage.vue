<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../api";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";
import { dateTime } from "../date";
import { useConfirmDecline } from "../decline";
import { useTask } from "../task";
import type { SwapView } from "../types";
const token = new URLSearchParams(location.hash.slice(1)).get("token") ?? "";
const entry = ref<SwapView>();
const { run, busy, error } = useTask();
const { confirmDeclineSwap } = useConfirmDecline();
void run(async () => {
  entry.value = await result(
    api.POST("/api/service-swap-link/preview", { body: { token } }),
  );
});
async function respond(answer: "ACCEPTED" | "DECLINED") {
  if (!entry.value) return;
  if (answer === "DECLINED" && !(await confirmDeclineSwap(entry.value))) return;
  return run(async () => {
    entry.value = await result(
      api.POST("/api/service-swap-link/respond", { body: { token, answer } }),
    );
    history.replaceState(history.state, "", location.pathname);
  });
}
</script>
<template>
  <PageHeading :title="$t('swap.title')" />
  <div class="panel stack">
    <Feedback :busy="busy" :error="error" />
    <template v-if="entry"
      ><h2>{{ entry.serviceName }}</h2>
      <p>{{ entry.eventTitle }} · {{ dateTime(entry.startsAt) }}</p>
      <p>{{ $t("swap." + entry.status) }}</p>
      <div v-if="entry.canRespond" class="actions">
        <q-btn
          color="primary"
          no-caps
          :label="$t('swap.accept')"
          :disable="busy"
          @click="respond('ACCEPTED')"
        /><q-btn
          outline
          color="primary"
          no-caps
          :label="$t('swap.decline')"
          :disable="busy"
          @click="respond('DECLINED')"
        />
      </div>
    </template>
    <RouterLink to="/meine-dienste">{{ $t("nav.mine") }}</RouterLink>
  </div>
</template>

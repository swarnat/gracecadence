<script setup lang="ts">
import { ref } from "vue";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { dateTime } from "../date";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
const props = defineProps<{ groupId?: string }>();
const entries = ref<z.infer<typeof dto.calendarFeedView>[]>([]);
const issued = ref<z.infer<typeof dto.calendarFeedIssued>>();
const { run, busy, error, notice } = useTask();
async function load() {
  entries.value = (await result(api.GET("/api/calendar/feeds"))).filter(
    ({ eventGroupId }) => eventGroupId === (props.groupId ?? null),
  );
}
void run(load);
function issue() {
  return run(async () => {
    issued.value = await result(
      api.POST("/api/calendar/feeds", {
        body: { eventGroupId: props.groupId ?? null },
      }),
    );
    await load();
  });
}
function revoke(id: string) {
  return run(async () => {
    await result(
      api.DELETE("/api/calendar/feeds/{id}", { params: { path: { id } } }),
    );
    if (issued.value?.id === id) issued.value = undefined;
    await load();
  }, "common.saved");
}
function copy() {
  return run(async () => {
    if (issued.value) await navigator.clipboard.writeText(issued.value.url);
  }, "common.saved");
}
</script>

<template>
  <section class="panel stack">
    <div class="toolbar">
      <div>
        <h2>{{ $t("feeds.title") }}</h2>
        <p v-if="!groupId" class="muted">{{ $t("feeds.personal") }}</p>
      </div>
      <q-btn
        outline
        color="primary"
        no-caps
        :label="$t('feeds.issue')"
        :disable="busy"
        @click="issue"
      />
    </div>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <div v-if="issued" class="stack">
      <p>{{ $t("feeds.linkHelp") }}</p>
      <label class="field"
        >{{ $t("feeds.link")
        }}<input
          :value="issued.url"
          type="url"
          readonly
          @focus="($event.target as HTMLInputElement).select()"
      /></label>
      <div>
        <q-btn
          outline
          color="primary"
          no-caps
          :label="$t('feeds.copy')"
          @click="copy"
        />
      </div>
    </div>
    <div v-for="entry in entries" :key="entry.id" class="toolbar">
      <span>{{ dateTime(entry.createdAt) }}</span><q-btn
        flat
        no-caps
        :label="$t('feeds.revoke')"
        :disable="busy"
        @click="revoke(entry.id)"
      />
    </div>
  </section>
</template>

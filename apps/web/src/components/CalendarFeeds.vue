<script setup lang="ts">
import { selectAll } from "../dom";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import { dateTime } from "../date";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import type { CalendarFeedIssued, CalendarFeedView } from "../types";
const props = defineProps<{ groupId?: string }>();
const entries = ref<CalendarFeedView[]>([]);
const issued = ref<CalendarFeedIssued>();
const { run, busy, error, notice } = useTask();
const { t } = useI18n();
const confirm = useConfirm();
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
async function revoke(id: string) {
  const confirmed = await confirm({
    title: t("feeds.revokeTitle"),
    message: t("feeds.revokeMessage"),
    action: t("feeds.revoke"),
    danger: true,
  });
  if (!confirmed) return;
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
        }}<input :value="issued.url" type="url" readonly @focus="selectAll"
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

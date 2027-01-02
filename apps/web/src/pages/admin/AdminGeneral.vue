<script setup lang="ts">
import {
  answerRetentionRange,
  defaultSettings,
} from "@gemeinde/contracts/administration";
import { ref } from "vue";
import { api, result } from "../../api";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Settings } from "../../types";
import { useAdminStore } from "./store";

const session = useSession();
const store = useAdminStore();
const { run, error, busy, notice } = useTask();
const settings = ref<Settings>({ ...defaultSettings, name: "" });
/** Loading would overwrite what somebody typed before. */
const loaded = ref(false);
/** Pages that the public pages link to. */
const links = ["imprint", "privacy"] as const;
function reset() {
  const saved = store.directory?.settings;
  if (!saved) return;
  const { name, reminderHours, answerRetentionDays } = saved;
  const { imprintUrl, privacyUrl } = saved;
  settings.value = {
    name,
    reminderHours,
    answerRetentionDays,
    imprintUrl,
    privacyUrl,
  };
}
void run(async () => {
  await store.ensure("directory", "mailFailures");
  reset();
  loaded.value = true;
});

function save() {
  return run(async () => {
    const saved = await result(
      api.PATCH("/api/admin/settings", {
        body: {
          ...settings.value,
          imprintUrl: settings.value.imprintUrl || null,
          privacyUrl: settings.value.privacyUrl || null,
        },
      }),
    );
    session.parishName = saved.name;
    await store.reload("directory");
    reset();
  }, "common.saved");
}
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <form v-if="loaded" class="stack" @submit.prevent="save">
    <p v-if="store.mailFailures !== undefined" class="muted">
      {{ $t("admin.mailFailures", { count: store.mailFailures }) }}
    </p>
    <div class="fields">
      <label class="field"
        >{{ $t("admin.parish") }}
        <input
          v-model="settings.name"
          required
          maxlength="150"
          :readonly="session.readOnly"
      /></label>
      <label class="field"
        >{{ $t("admin.reminder") }}
        <input
          v-model.number="settings.reminderHours"
          type="number"
          min="1"
          max="720"
          required
          :readonly="session.readOnly"
      /></label>
      <label class="field"
        >{{ $t("admin.answerRetention") }}
        <input
          v-model.number="settings.answerRetentionDays"
          type="number"
          :min="answerRetentionRange.min"
          :max="answerRetentionRange.max"
          required
          :readonly="session.readOnly"
      /></label>
    </div>
    <p class="muted">{{ $t("admin.answerRetentionHint") }}</p>
    <div class="fields">
      <label v-for="key in links" :key="key" class="field"
        >{{ $t("admin." + key) }}
        <input
          v-model.trim="settings[`${key}Url`]"
          type="url"
          maxlength="500"
          :readonly="session.readOnly"
      /></label>
    </div>
    <p class="muted">{{ $t("admin.publicLinksHint") }}</p>
    <FormActions
      v-if="!session.readOnly"
      :label="$t('common.save')"
      :busy="busy"
    />
  </form>
</template>

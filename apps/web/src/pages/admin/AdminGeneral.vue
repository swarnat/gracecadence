<script setup lang="ts">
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
const settings = ref<Settings>({ name: "", reminderHours: 48 });
function reset() {
  const saved = store.directory?.settings;
  if (saved)
    settings.value = { name: saved.name, reminderHours: saved.reminderHours };
}
void run(async () => {
  await store.ensure("directory", "mailFailures");
  reset();
});

function save() {
  return run(async () => {
    const saved = await result(
      api.PATCH("/api/admin/settings", { body: settings.value }),
    );
    session.parishName = saved.name;
    await store.reload("directory");
    reset();
  }, "common.saved");
}
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <form class="stack" @submit.prevent="save">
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
    </div>
    <FormActions
      v-if="!session.readOnly"
      :label="$t('common.save')"
      :busy="busy"
    />
  </form>
</template>

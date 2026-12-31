<script setup lang="ts">
import { notificationMail } from "@gemeinde/contracts/notifications";
import { ref } from "vue";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { NotificationSetting } from "../../types";
import Feedback from "../Feedback.vue";

/** When the signed-in person gets mails about what is new. */
const { run, busy, error, notice } = useTask();
const settings = ref<NotificationSetting[]>([]);
void run(async () => {
  settings.value = await result(api.GET("/api/notifications/settings"));
});
const save = (body: NotificationSetting) =>
  run(async () => {
    await result(api.PATCH("/api/notifications/settings", { body }));
  }, "common.saved");
</script>

<template>
  <section class="panel stack">
    <h2>{{ $t("notifications.settings") }}</h2>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <label v-for="setting in settings" :key="setting.category" class="field"
      >{{ $t("notifications.categories." + setting.category) }}
      <select v-model="setting.mail" @change="save(setting)">
        <option
          v-for="mail in notificationMail.options"
          :key="mail"
          :value="mail"
        >
          {{ $t("notifications.mail." + mail) }}
        </option>
      </select></label
    >
    <p class="small muted">{{ $t("notifications.settingsHint") }}</p>
  </section>
</template>

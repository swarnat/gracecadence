<script setup lang="ts">
import { notificationMail } from "@gemeinde/contracts/notifications";
import { ref } from "vue";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { NotificationSetting, PushDevices } from "../../types";
import Feedback from "../Feedback.vue";
import PushDevicesPanel from "./PushDevicesPanel.vue";

/** What the signed-in person is told about, and how. */
const { run, busy, error, notice } = useTask();
const settings = ref<NotificationSetting[]>([]);
const devices = ref<PushDevices>();
async function loadDevices() {
  devices.value = await result(api.GET("/api/notifications/devices"));
}
void run(async () => {
  settings.value = await result(api.GET("/api/notifications/settings"));
  await loadDevices();
});
const save = (body: NotificationSetting) =>
  run(async () => {
    await result(api.PATCH("/api/notifications/settings", { body }));
  }, "common.saved");
</script>

<template>
  <section class="panel stack" aria-labelledby="notification-settings">
    <h2 id="notification-settings">{{ $t("notifications.settings") }}</h2>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <fieldset
      v-for="setting in settings"
      :key="setting.category"
      class="category"
    >
      <legend>{{ $t("notifications.categories." + setting.category) }}</legend>
      <select
        v-if="setting.mail"
        v-model="setting.mail"
        :aria-label="
          $t('notifications.mailFor', {
            category: $t('notifications.categories.' + setting.category),
          })
        "
        @change="save(setting)"
      >
        <option
          v-for="mail in notificationMail.options"
          :key="mail"
          :value="mail"
        >
          {{ $t("notifications.mail." + mail) }}
        </option>
      </select>
      <span v-else>{{ $t("notifications.alwaysMail") }}</span>
      <label v-if="devices?.publicKey" class="check">
        <input
          v-model="setting.push"
          type="checkbox"
          :aria-label="
            $t('notifications.pushFor', {
              category: $t('notifications.categories.' + setting.category),
            })
          "
          @change="save(setting)"
        />
        {{ $t("notifications.push") }}
      </label>
    </fieldset>
    <p class="small muted">{{ $t("notifications.settingsHint") }}</p>
    <PushDevicesPanel
      v-if="devices?.publicKey"
      :public-key="devices.publicKey"
      :devices="devices.devices"
      @changed="run(loadDevices)"
    />
  </section>
</template>

<style scoped>
.category {
  border: 0;
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
}
.category legend {
  font: var(--type-body-strong);
}
.category select {
  width: auto;
}
</style>

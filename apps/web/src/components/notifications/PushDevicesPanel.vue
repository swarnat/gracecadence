<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { dateTime } from "../../date";
import {
  allowHints,
  currentSubscription,
  pushInstalled,
  pushSupported,
  subscribeDevice,
  unsubscribeDevice,
} from "../../push";
import { useTask } from "../../task";
import type { PushDevices } from "../../types";
import Feedback from "../Feedback.vue";

/** Turns hints on and off for this browser and lists the other ones. */
const props = defineProps<{
  publicKey: string;
  devices: PushDevices["devices"];
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const { run, busy, error } = useTask();
const supported = pushSupported();
/** The address that the push service gave this browser. */
const endpoint = ref<string>();
async function look() {
  endpoint.value = (await currentSubscription())?.endpoint;
}
void run(look);
const current = computed(() =>
  props.devices.find((device) => device.endpoint === endpoint.value),
);
const others = computed(() =>
  props.devices.filter((device) => device !== current.value),
);

const enable = () =>
  run(async () => {
    if (!(await pushInstalled()))
      throw new Error(t("notifications.devices.notInstalled"));
    if (!(await allowHints()))
      throw new Error(t("notifications.devices.denied"));
    await subscribeDevice(props.publicKey);
    await look();
    emit("changed");
  });
const remove = (id: string) =>
  run(async () => {
    if (id === current.value?.id) await unsubscribeDevice();
    await result(
      api.DELETE("/api/notifications/devices/{id}", {
        params: { path: { id } },
      }),
    );
    await look();
    emit("changed");
  });
</script>

<template>
  <h3>{{ $t("notifications.devices.title") }}</h3>
  <Feedback :error="error" :busy="busy" />
  <p v-if="!supported" class="muted">
    {{ $t("notifications.devices.unsupported") }}
  </p>
  <template v-else-if="current">
    <p>{{ $t("notifications.devices.enabled") }}</p>
    <div class="actions">
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('notifications.devices.disable')"
        :disable="busy"
        @click="remove(current.id)"
      />
    </div>
  </template>
  <template v-else>
    <p class="muted">{{ $t("notifications.devices.hint") }}</p>
    <div class="actions">
      <q-btn
        color="primary"
        no-caps
        :label="$t('notifications.devices.enable')"
        :disable="busy"
        @click="enable"
      />
    </div>
  </template>
  <template v-if="others.length">
    <h3>{{ $t("notifications.devices.others") }}</h3>
    <ul>
      <li v-for="device in others" :key="device.id">
        {{
          $t("notifications.devices.since", { at: dateTime(device.createdAt) })
        }}
        <q-btn
          flat
          no-caps
          :label="$t('notifications.devices.remove')"
          :disable="busy"
          @click="remove(device.id)"
        />
      </li>
    </ul>
  </template>
</template>

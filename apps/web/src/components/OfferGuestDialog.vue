<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result } from "../api";
import { useLatest } from "../latest";
import { useTask } from "../task";
import type { Registration, RegistrationForm, StaffGuestInput } from "../types";
import Feedback from "./Feedback.vue";
import GuestRegistrationForm from "./GuestRegistrationForm.vue";

/** Registers people who are not among the known people yet. */
const open = defineModel<boolean>({ required: true });
const props = defineProps<{ offerId: string }>();
const emit = defineEmits<{ saved: [registrations: Registration[]] }>();
const { run, busy, error } = useTask();
const form = ref<RegistrationForm>();

const latest = useLatest((signal, id: string) =>
  result(
    api.GET("/api/offers/{id}/registrations/form", {
      params: { path: { id } },
      signal,
    }),
  ),
);
watch(open, (opened) => {
  form.value = undefined;
  latest.abort();
  if (opened)
    void run(async () => {
      form.value = await latest.run(props.offerId);
    });
});

async function send(body: StaffGuestInput) {
  const saved = await result(
    api.POST("/api/offers/{id}/registrations/guests", {
      params: { path: { id: props.offerId } },
      body,
    }),
  );
  open.value = false;
  emit("saved", saved);
}
</script>

<template>
  <q-dialog v-model="open">
    <q-card class="dialog-panel">
      <Feedback :busy="busy" :error="error" />
      <GuestRegistrationForm
        v-if="form"
        :offer="form"
        :send="send"
        staff
        @cancel="open = false"
      />
    </q-card>
  </q-dialog>
</template>

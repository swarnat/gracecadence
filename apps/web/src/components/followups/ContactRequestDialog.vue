<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import { blankContact, contactInput } from "../../contact-draft";
import { useTask } from "../../task";
import type { ContactForm } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import ContactFields from "./ContactFields.vue";

/** Enters what somebody asked in person or on the phone. */
const emit = defineEmits<{ saved: []; close: [] }>();
const { run, busy, error } = useTask();
const form = ref<ContactForm>();
const draft = ref(blankContact());
void run(async () => {
  form.value = await result(api.GET("/api/contact-requests/form"));
});
const save = () =>
  run(async () => {
    await result(
      api.POST("/api/contact-requests", { body: contactInput(draft.value) }),
    );
    emit("saved");
  });
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t("contact.record") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <template v-if="form">
          <ContactFields v-model="draft" :form="form" staff />
          <small class="muted">{{ $t("contact.recordHint") }}</small>
        </template>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          :disabled="!form"
          cancelable
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

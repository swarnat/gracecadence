<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { Newsletter } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";

/** Ends the subscriptions of an address for somebody who asked for it. */
const props = defineProps<{ newsletter: Newsletter }>();
const emit = defineEmits<{ removed: []; close: [] }>();
const { run, busy, error } = useTask();
const email = ref("");
const remove = () =>
  run(async () => {
    await result(
      api.POST("/api/newsletters/{id}/remove-address", {
        params: { path: { id: props.newsletter.id } },
        body: { email: email.value },
      }),
    );
    emit("removed");
  });
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="remove">
        <h2>{{ $t("newsletters.removeAddress") }}</h2>
        <p class="muted">{{ newsletter.name }}</p>
        <p>{{ $t("newsletters.removeHint") }}</p>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("newsletters.email") }}
          <input v-model="email" type="email" required
        /></label>
        <FormActions
          :label="$t('newsletters.removeAddress')"
          :busy="busy"
          cancelable
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

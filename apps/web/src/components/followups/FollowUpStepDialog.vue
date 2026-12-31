<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import { addDays, berlinDay } from "../../date";
import { useTask } from "../../task";
import type { FollowUp } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";

/** Finishes a follow-up with its result or moves it to another day. */
const props = defineProps<{
  followUp: FollowUp;
  step: "complete" | "postpone";
}>();
const emit = defineEmits<{ saved: []; close: [] }>();
const { run, busy, error } = useTask();
const today = berlinDay();
const week = 7;
const outcome = ref("");
const dueOn = ref(addDays(today, week));

const save = () =>
  run(async () => {
    const { id, revision } = props.followUp;
    const params = { path: { id } };
    if (props.step === "complete")
      await result(
        api.POST("/api/follow-ups/{id}/complete", {
          params,
          body: { revision, result: outcome.value },
        }),
      );
    else
      await result(
        api.POST("/api/follow-ups/{id}/postpone", {
          params,
          body: { revision, dueOn: dueOn.value },
        }),
      );
    emit("saved");
  });
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>
          {{
            $t(
              step === "complete"
                ? "followUps.completeTitle"
                : "followUps.postponeTitle",
            )
          }}
        </h2>
        <p>{{ followUp.title }}</p>
        <Feedback :error="error" :busy="busy" />
        <template v-if="step === 'complete'">
          <label class="field"
            >{{ $t("followUps.result") }}
            <textarea v-model="outcome" rows="4" maxlength="5000" />
          </label>
          <small class="muted">{{ $t("followUps.completeHint") }}</small>
        </template>
        <label v-else class="field"
          >{{ $t("followUps.postponeTo") }}
          <input v-model="dueOn" type="date" :min="today" required />
        </label>
        <FormActions
          :label="
            $t(
              step === 'complete' ? 'followUps.complete' : 'followUps.postpone',
            )
          "
          :busy="busy"
          cancelable
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

<script setup lang="ts">
import { eventRemoval } from "@gemeinde/contracts/events";
import { ref } from "vue";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { EventRemoval } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";

/** Removes an event and decides what visitors see of a published one. */
const props = defineProps<{ eventId: string; published: boolean }>();
const emit = defineEmits<{ archived: []; cancel: [] }>();
const { run, busy, error } = useTask();
const publicly = ref<EventRemoval>("CANCELED");
const archive = () =>
  run(async () => {
    await result(
      api.PATCH("/api/events/{id}/archive", {
        params: { path: { id: props.eventId } },
        body: { publicly: publicly.value },
      }),
    );
    emit("archived");
  });
</script>

<template>
  <q-card class="dialog-panel">
    <form class="stack" @submit.prevent="archive">
      <h2>{{ $t("events.archiveTitle") }}</h2>
      <Feedback :error="error" />
      <p>{{ $t("events.archiveMessage") }}</p>
      <fieldset v-if="published" class="stack">
        <legend>{{ $t("publicPages.removal.label") }}</legend>
        <label
          v-for="removal in eventRemoval.options"
          :key="removal"
          class="check"
        >
          <input v-model="publicly" type="radio" :value="removal" />
          {{ $t("publicPages.removal." + removal) }}
        </label>
      </fieldset>
      <FormActions
        cancelable
        danger
        :busy="busy"
        :label="$t('common.archive')"
        @cancel="emit('cancel')"
      />
    </form>
  </q-card>
</template>

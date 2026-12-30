<script setup lang="ts">
import SearchSelect from "./SearchSelect.vue";
import { useI18n } from "vue-i18n";
import FormActions from "./FormActions.vue";
import { ref } from "vue";

import { api, result } from "../api";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import type { AssignmentCandidate } from "../types";

const props = defineProps<{ id: string; replacement: boolean }>();
const emit = defineEmits<{ saved: []; cancel: [] }>();
const people = ref<AssignmentCandidate[]>([]);
const personId = ref("");
const { run, error, busy } = useTask();
const { t } = useI18n();
void run(async () => {
  people.value = await result(
    api.GET("/api/positions/{id}/candidates", {
      params: { path: { id: props.id } },
    }),
  );
});
/** Name and everything that speaks for or against asking the person. */
function describe(person: AssignmentCandidate) {
  return [
    `${person.firstName} ${person.lastName}`,
    person.absent && t("availability.absent"),
    person.preference && t("availability." + person.preference),
    t("availability.workload", { count: person.acceptedLastEightWeeks }),
    person.aboveMonthlyLimit && t("availability.limitReached"),
    person.hasOverlap && t("availability.overlap"),
  ]
    .filter(Boolean)
    .join(" · ");
}
function save() {
  return run(async () => {
    await result(
      api.POST("/api/positions/{id}/request", {
        params: { path: { id: props.id } },
        body: { personId: personId.value },
      }),
    );
    emit("saved");
  });
}
</script>

<template>
  <q-card class="dialog-panel">
    <form class="stack" @submit.prevent="save">
      <h2>{{ $t(replacement ? "service.replacement" : "service.request") }}</h2>
      <Feedback :error="error" :busy="busy" />
      <SearchSelect
        v-model="personId"
        :label="$t('service.candidates')"
        :choices="
          people.map((person) => ({ id: person.id, name: describe(person) }))
        "
        required
      />
      <p v-if="!busy && !people.length" class="muted">
        {{ $t("service.noCandidates") }}
      </p>
      <FormActions
        :label="$t('service.request')"
        :busy="busy"
        :disabled="!personId"
        cancelable
        @cancel="emit('cancel')"
      />
    </form>
  </q-card>
</template>

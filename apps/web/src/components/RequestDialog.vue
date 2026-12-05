<script setup lang="ts">
import { ref } from "vue";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";

import { api, result } from "../api";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";

const props = defineProps<{ id: string; replacement: boolean }>();
const emit = defineEmits<{ saved: []; cancel: [] }>();
const people = ref<z.infer<typeof dto.assignmentCandidate>[]>([]);
const personId = ref("");
const { run, error, busy } = useTask();
void run(async () => {
  people.value = await result(
    api.GET("/api/positions/{id}/candidates", {
      params: { path: { id: props.id } },
    }),
  );
});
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
      <label class="field"
        >{{ $t("service.candidates") }}
        <select v-model="personId" required>
          <option value="">{{ $t("common.choose") }}</option>
          <option v-for="person in people" :key="person.id" :value="person.id">
            {{ person.firstName }} {{ person.lastName }}
            {{ person.absent ? " · " + $t("availability.absent") : "" }}
            {{
              person.preference
                ? " · " + $t("availability." + person.preference)
                : ""
            }}
            ·
            {{
              $t("availability.workload", {
                count: person.acceptedLastEightWeeks,
              })
            }}
            {{
              person.aboveMonthlyLimit
                ? " · " + $t("availability.limitReached")
                : ""
            }}
            {{ person.hasOverlap ? " · " + $t("availability.overlap") : "" }}
          </option>
        </select>
      </label>
      <p v-if="!busy && !people.length" class="muted">
        {{ $t("service.noCandidates") }}
      </p>
      <div class="actions">
        <q-btn
          type="submit"
          no-caps
          color="primary"
          :disable="busy || !personId"
          :label="$t('service.request')"
        /><q-btn
          flat
          no-caps
          :label="$t('common.cancel')"
          @click="emit('cancel')"
        />
      </div>
    </form>
  </q-card>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import { dateTime } from "../../date";
import { useTask } from "../../task";
import type { RoutineRun } from "../../types";
import Feedback from "../Feedback.vue";

/** The latest runs of a routine. */
const props = defineProps<{ routineId: string }>();
const { run, busy, error } = useTask();
const runs = ref<RoutineRun[]>();
void run(async () => {
  runs.value = await result(
    api.GET("/api/routines/{id}/runs", {
      params: { path: { id: props.routineId } },
    }),
  );
});
</script>

<template>
  <Feedback :error="error" :busy="busy" />
  <p v-if="runs && !runs.length" class="muted">{{ $t("routines.noRuns") }}</p>
  <ul v-else-if="runs">
    <li v-for="{ id, person, createdAt, outcome } in runs" :key="id">
      {{ dateTime(createdAt) }} ·
      {{
        person
          ? person.firstName + " " + person.lastName
          : $t("routines.hiddenPerson")
      }}
      · {{ $t("routines.outcomes." + outcome) }}
    </li>
  </ul>
</template>

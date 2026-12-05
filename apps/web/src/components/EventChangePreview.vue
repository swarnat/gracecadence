<script setup lang="ts">
import { ref, watch } from "vue";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { canReconfirm } from "../event-change-reconfirmation";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";

const props = defineProps<{
  eventId: string;
  schedule: z.infer<typeof dto.scheduleInput>;
  saving: boolean;
  scope?: z.infer<typeof dto.seriesScope>;
  rule?: z.infer<typeof dto.recurrenceInput>;
}>();
const emit = defineEmits<{ confirm: [reconfirm: boolean]; cancel: [] }>();
const changes = ref<z.infer<typeof dto.eventChangePreview>>();
const reconfirm = ref(false);
const { run, busy, error } = useTask();
watch(
  () => [props.eventId, props.schedule, props.scope, props.rule],
  () =>
    void run(async () => {
      changes.value = await result(
        api.POST("/api/events/{id}/preview-change", {
          params: { path: { id: props.eventId } },
          body: {
            schedule: props.schedule,
            scope: props.scope,
            rule: props.rule,
          },
        }),
      );
    }),
  { immediate: true },
);
</script>

<template>
  <div class="stack">
    <h2>{{ $t("changes.title") }}</h2>
    <Feedback :busy="busy" :error="error" />
    <template v-if="changes">
      <p
        v-if="
          !changes.assignments.length &&
          !changes.tasks.length &&
          !changes.bookings.length
        "
        class="muted"
      >
        {{ $t("changes.none") }}
      </p>
      <div v-if="changes.bookings.length">
        <h3>{{ $t("changes.bookings") }}</h3>
        <ul>
          <li v-for="(row, index) in changes.bookings" :key="index">
            {{ row.name }} · {{ $t("resources." + row.status) }}
            <strong v-if="row.conflict" class="warning-text"
              >· {{ $t("changes.conflict") }}</strong
            >
          </li>
        </ul>
      </div>
      <div v-if="changes.assignments.length">
        <h3>{{ $t("changes.assignments") }}</h3>
        <ul>
          <li v-for="(row, index) in changes.assignments" :key="index">
            {{ row.service }} · {{ $t("state." + row.state) }} ·
            {{
              row.person
                ? row.person.firstName + " " + row.person.lastName
                : $t("changes.unidentified")
            }}
            <strong v-if="row.absent">· {{ $t("availability.absent") }}</strong>
            <strong v-if="row.overlap"
              >· {{ $t("availability.overlap") }}</strong
            >
          </li>
        </ul>
      </div>
      <div v-if="changes.tasks.length">
        <h3>{{ $t("changes.tasks") }}</h3>
        <ul>
          <li v-for="(row, index) in changes.tasks" :key="index">
            {{ row.title }} ·
            {{
              row.person
                ? row.person.firstName + " " + row.person.lastName
                : $t("changes.unidentified")
            }}
            <strong v-if="row.absent">· {{ $t("availability.absent") }}</strong>
            <strong v-if="row.overlap"
              >· {{ $t("availability.overlap") }}</strong
            >
          </li>
        </ul>
      </div>
      <label v-if="canReconfirm(changes.assignments)" class="check"
        ><input v-model="reconfirm" type="checkbox" />
        {{ $t("changes.reconfirm") }}</label
      >
    </template>
    <div class="actions">
      <q-btn
        color="primary"
        no-caps
        :label="$t('changes.confirm')"
        :disable="!changes || saving || busy"
        @click="emit('confirm', reconfirm)"
      />
      <q-btn
        flat
        no-caps
        :label="$t('common.cancel')"
        @click="emit('cancel')"
      />
    </div>
  </div>
</template>
<style scoped>
.warning-text {
  color: var(--warning-ink);
}
</style>

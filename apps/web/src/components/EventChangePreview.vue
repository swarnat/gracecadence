<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { canReconfirm } from "../event-change-reconfirmation";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import type {
  EventChangePreview,
  RecurrenceInput,
  ScheduleInput,
  SeriesScope,
} from "../types";

const props = defineProps<{
  eventId: string;
  schedule: ScheduleInput;
  saving: boolean;
  scope?: SeriesScope;
  rule?: RecurrenceInput;
}>();
const emit = defineEmits<{ confirm: [reconfirm: boolean]; cancel: [] }>();
const changes = ref<EventChangePreview>();
const reconfirm = ref(false);
const { run, busy, error } = useTask();
const { t } = useI18n();
function personName(
  person: { firstName: string; lastName: string } | null | undefined,
) {
  return person
    ? person.firstName + " " + person.lastName
    : t("changes.unidentified");
}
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
            {{ personName(row.person) }}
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
            {{ personName(row.person) }}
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
    <FormActions
      :label="$t('changes.confirm')"
      :disabled="!changes || saving || busy"
      cancelable
      submit-type="button"
      @cancel="emit('cancel')"
      @submit="emit('confirm', reconfirm)"
    />
  </div>
</template>
<style scoped>
.warning-text {
  color: var(--warning);
}
</style>

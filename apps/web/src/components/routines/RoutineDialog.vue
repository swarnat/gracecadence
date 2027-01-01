<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { personChoices } from "../../option-search";
import { draftOf, routineOf } from "../../routine-draft";
import { useTask } from "../../task";
import type { PersonLabel, Routine, RoutineOptions } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import SearchSelect from "../SearchSelect.vue";
import RoutinePreview from "./RoutinePreview.vue";
import RoutineTrigger from "./RoutineTrigger.vue";

/** Adds a routine or changes one. */
const props = defineProps<{ routine?: Routine; options: RoutineOptions }>();
const emit = defineEmits<{ saved: []; close: [] }>();
const { t } = useI18n();
const { run, busy, error } = useTask();
const { routine, options } = props;
const placeholders = {
  first: "{{Vorname}}",
  last: "{{Nachname}}",
  email: "{{Email}}",
  group: "{{Gruppe}}",
};

const draft = ref({
  ...draftOf(routine),
  ...(!routine && !options.groups.length && { kind: "PERSON_STATUS" as const }),
});
const input = computed(() => routineOf(draft.value));
const acts = computed(() => !!input.value.templateId || !!input.value.followUp);

/** What the routine had before may be archived by now but stays chosen. */
const templates = computed(() => {
  const { templateId, templateName } = routine ?? {};
  const known = options.templates.some(({ id }) => id === templateId);
  return [
    { id: null, name: t("routines.noTemplate") },
    ...(templateId && templateName && !known
      ? [{ id: templateId, name: templateName }]
      : []),
    ...options.templates,
  ];
});
const assignees = ref<PersonLabel[]>([]);
const responsible = computed(() => {
  const chosen = routine?.followUp?.responsibleId;
  const present = routine?.responsible;
  const missing = chosen && !assignees.value.some(({ id }) => id === chosen);
  return [
    { id: null, name: t("followUps.noResponsible") },
    // Whoever may not be seen here stays chosen as well.
    ...(missing && !present
      ? [{ id: chosen, name: t("routines.hiddenResponsible") }]
      : []),
    ...personChoices([
      ...(missing && present ? [present] : []),
      ...assignees.value,
    ]),
  ];
});
void run(async () => {
  assignees.value = await result(api.GET("/api/follow-ups/assignees"));
});

const save = () =>
  run(async () => {
    if (routine)
      await result(
        api.PATCH("/api/routines/{id}", {
          params: { path: { id: routine.id } },
          body: { ...input.value, revision: routine.revision },
        }),
      );
    else await result(api.POST("/api/routines", { body: input.value }));
    emit("saved");
  });
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(routine ? "routines.edit" : "routines.new") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("common.name") }}
          <input v-model="draft.name" maxlength="150" required />
        </label>
        <RoutineTrigger v-model="draft" :options="options" :routine="routine" />
        <div>
          <SearchSelect
            v-model="draft.templateId"
            :label="$t('routines.template')"
            :choices="templates"
            aria-describedby="template-hint"
          />
          <small id="template-hint" class="muted">{{
            $t("routines.templateHint", placeholders)
          }}</small>
        </div>
        <label class="check"
          ><input v-model="draft.createsTask" type="checkbox" />
          {{ $t("routines.createsTask") }}</label
        >
        <template v-if="draft.createsTask">
          <div class="fields">
            <label class="field"
              >{{ $t("routines.taskTitle") }}
              <input v-model="draft.title" maxlength="150" required />
            </label>
            <label class="field"
              >{{ $t("routines.dueInDays") }}
              <input
                v-model.number="draft.dueInDays"
                type="number"
                min="0"
                max="365"
                required
              />
            </label>
          </div>
          <div>
            <SearchSelect
              v-model="draft.responsibleId"
              :label="$t('routines.responsible')"
              :choices="responsible"
              aria-describedby="routine-responsible-hint"
            />
            <small id="routine-responsible-hint" class="muted">{{
              $t("routines.responsibleHint")
            }}</small>
          </div>
          <label class="field"
            >{{ $t("routines.note") }}
            <textarea v-model="draft.note" rows="3" maxlength="5000" />
          </label>
        </template>
        <RoutinePreview v-if="acts" :routine="input" />
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          :disabled="!acts"
          cancelable
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

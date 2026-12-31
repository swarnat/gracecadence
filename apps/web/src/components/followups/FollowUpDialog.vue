<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { addDays, berlinDay } from "../../date";
import { personChoices } from "../../option-search";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { FollowUp, FollowUpInput, PersonLabel } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import SearchSelect from "../SearchSelect.vue";

/** Adds a follow-up for a person or changes one. */
const props = defineProps<{
  followUp?: FollowUp;
  /** Whom a new one is about; without it, the form asks. */
  personId?: string;
}>();
const emit = defineEmits<{ saved: []; close: [] }>();
const { t } = useI18n();
const session = useSession();
const { run, busy, error } = useTask();
const defaultDays = 7;

const people = ref<PersonLabel[]>([]);
const assignees = ref<PersonLabel[]>([]);
const about = ref(props.personId ?? "");
const { followUp } = props;
const draft = ref<FollowUpInput>({
  title: followUp?.title ?? "",
  note: followUp?.note ?? "",
  dueOn: followUp?.dueOn ?? addDays(berlinDay(), defaultDays),
  responsibleId: followUp
    ? (followUp.responsible?.id ?? null)
    : (session.actor?.personId ?? null),
});
/** Handing it over needs the right to manage it. */
const assigns = !followUp || followUp.canManage;
const responsibleChoices = computed(() => {
  const present = followUp?.responsible;
  const missing =
    present && !assignees.value.some(({ id }) => id === present.id)
      ? [present]
      : [];
  return [
    { id: null, name: t("followUps.noResponsible") },
    ...personChoices([...missing, ...assignees.value]),
  ];
});

void run(async () => {
  if (assigns)
    assignees.value = await result(api.GET("/api/follow-ups/assignees"));
  if (!followUp && !props.personId)
    people.value = await result(api.GET("/api/people/names"));
});
const save = () =>
  run(async () => {
    if (followUp)
      await result(
        api.PATCH("/api/follow-ups/{id}", {
          params: { path: { id: followUp.id } },
          body: { ...draft.value, revision: followUp.revision },
        }),
      );
    else
      await result(
        api.POST("/api/follow-ups", {
          body: { ...draft.value, personId: about.value },
        }),
      );
    emit("saved");
  });
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(followUp ? "followUps.edit" : "followUps.new") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <SearchSelect
          v-if="!followUp && !personId"
          v-model="about"
          :label="$t('followUps.person')"
          :choices="personChoices(people)"
          required
        />
        <label class="field"
          >{{ $t("followUps.name") }}
          <input v-model="draft.title" maxlength="150" required />
        </label>
        <label class="field"
          >{{ $t("followUps.dueOn") }}
          <input v-model="draft.dueOn" type="date" required />
        </label>
        <div v-if="assigns">
          <SearchSelect
            v-model="draft.responsibleId"
            :label="$t('followUps.responsible')"
            :choices="responsibleChoices"
            aria-describedby="responsible-hint"
          />
          <small id="responsible-hint" class="muted">{{
            $t("followUps.responsibleHint")
          }}</small>
        </div>
        <label class="field"
          >{{ $t("followUps.note") }}
          <textarea v-model="draft.note" rows="4" maxlength="5000" />
        </label>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          :disabled="!followUp && !about"
          cancelable
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

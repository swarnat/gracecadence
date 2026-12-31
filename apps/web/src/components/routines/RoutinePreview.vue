<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api, result } from "../../api";
import { formatDay } from "../../date";
import { useLatest } from "../../latest";
import { personChoices } from "../../option-search";
import { useTask } from "../../task";
import type { PersonLabel, RoutineInput, RoutinePreview } from "../../types";
import Feedback from "../Feedback.vue";
import SearchSelect from "../SearchSelect.vue";

/** Shows what the routine in the form would do for one person. */
const props = defineProps<{ routine: RoutineInput }>();
const { run, busy, error } = useTask();
const people = ref<PersonLabel[]>([]);
const personId = ref("");
const preview = ref<RoutinePreview>();

const groupId = computed(() =>
  props.routine.trigger.kind === "MEMBERSHIP"
    ? props.routine.trigger.groupId
    : undefined,
);
const choices = useLatest(async (signal): Promise<PersonLabel[]> => {
  if (groupId.value === "") return [];
  if (!groupId.value) return result(api.GET("/api/people/names", { signal }));
  const members = await result(
    api.GET("/api/groups/{id}/member-history", {
      params: { path: { id: groupId.value } },
      signal,
    }),
  );
  return [
    ...new Map(members.map(({ person }) => [person.id, person])).values(),
  ];
});
async function loadPeople() {
  personId.value = "";
  people.value = [];
  people.value = (await choices.run()) ?? people.value;
}
watch(groupId, () => void run(loadPeople), { immediate: true });
const latest = useLatest((signal) =>
  result(
    api.POST("/api/routines/preview", {
      body: { routine: props.routine, personId: personId.value },
      signal,
    }),
  ),
);
// An answer for what the form said before must not appear.
watch(
  () => [props.routine, personId.value],
  () => {
    latest.abort();
    preview.value = undefined;
  },
);
const show = () =>
  run(async () => {
    preview.value = await latest.run();
  });
const nameOf = ({ firstName, lastName }: PersonLabel) =>
  firstName + " " + lastName;
</script>

<template>
  <fieldset class="stack preview">
    <legend>{{ $t("routines.preview") }}</legend>
    <small class="muted">{{ $t("routines.previewHint") }}</small>
    <Feedback :error="error" :busy="busy" />
    <SearchSelect
      v-model="personId"
      :label="$t('routines.previewFor')"
      :choices="personChoices(people)"
    />
    <div>
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('routines.preview')"
        :disable="busy || !personId"
        @click="show"
      />
    </div>
    <div v-if="preview" class="stack" role="status">
      <template v-if="preview.mail">
        <p v-if="preview.mail.hasAddress === false">
          {{
            $t("routines.previewNoAddress", {
              name: nameOf(preview.mail.recipient),
            })
          }}
        </p>
        <template v-else>
          <strong>{{
            $t("routines.previewMail", { name: nameOf(preview.mail.recipient) })
          }}</strong>
          <span>{{ preview.mail.subject }}</span>
          <p class="text">{{ preview.mail.text }}</p>
          <small v-if="preview.mail.missing.length" class="muted">{{
            $t("routines.previewMissing", {
              fields: preview.mail.missing.join(", "),
            })
          }}</small>
        </template>
      </template>
      <template v-if="preview.followUp">
        <strong>{{
          $t("routines.previewTask", { day: formatDay(preview.followUp.dueOn) })
        }}</strong>
        <span>{{ preview.followUp.title }}</span>
        <p v-if="preview.followUp.note" class="text">
          {{ preview.followUp.note }}
        </p>
        <span class="muted">{{
          $t("routines.previewResponsible", {
            name: preview.followUp.responsible
              ? nameOf(preview.followUp.responsible)
              : $t("followUps.noResponsible"),
          })
        }}</span>
      </template>
    </div>
  </fieldset>
</template>

<style scoped>
.preview {
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  margin: 0;
  padding: var(--space-3);
}
.text {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>

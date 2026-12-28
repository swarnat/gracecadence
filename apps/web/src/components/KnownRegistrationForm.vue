<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import {
  answersInput,
  blankAnswers,
  type RegistrationQuestions,
} from "../registration-entries";
import { useTask } from "../task";
import type { PersonLabel, RegistrationInput } from "../types";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import RegistrationAnswers from "./RegistrationAnswers.vue";

/** Registers people on record; render it anew for other people. */
const props = defineProps<{
  people: PersonLabel[];
  questions: RegistrationQuestions;
  send: (input: Omit<RegistrationInput, "offerId">) => Promise<void>;
}>();
const emit = defineEmits<{ cancel: [] }>();
const { t } = useI18n();
const { run, busy, error } = useTask();

/** Stays the same while the form is open, so a retry registers only once. */
const submissionId = crypto.randomUUID();
const entries = ref(
  props.people.map((person) => ({
    person,
    selected: props.people.length === 1,
    answers: blankAnswers(props.questions),
  })),
);
const selected = computed(() =>
  entries.value.filter((entry) => entry.selected),
);
const asks = computed(
  () => props.questions.roles.length > 1 || props.questions.fields.length > 0,
);

function submit() {
  return run(async () => {
    if (!selected.value.length) throw new Error(t("registrations.choose"));
    await props.send({
      id: submissionId,
      entries: selected.value.map(({ person, answers }) => ({
        personId: person.id,
        ...answersInput(props.questions, answers),
      })),
    });
  });
}
</script>

<template>
  <form class="stack" @submit.prevent="submit">
    <fieldset class="stack">
      <legend>{{ $t("registrations.who") }}</legend>
      <label v-for="entry in entries" :key="entry.person.id" class="check"
        ><input v-model="entry.selected" type="checkbox" />
        {{ entry.person.firstName }} {{ entry.person.lastName }}</label
      >
      <p v-if="entries.length > 1" class="muted">
        {{ $t("registrations.together") }}
      </p>
    </fieldset>
    <template v-if="asks">
      <fieldset v-for="entry in selected" :key="entry.person.id" class="stack">
        <legend>
          {{ entry.person.firstName }} {{ entry.person.lastName }}
        </legend>
        <RegistrationAnswers v-model="entry.answers" :questions="questions" />
      </fieldset>
    </template>
    <Feedback :busy="busy" :error="error" />
    <FormActions
      :label="$t('registrations.submit')"
      :busy="busy"
      cancelable
      :cancel-disabled="busy"
      @cancel="emit('cancel')"
    />
  </form>
</template>

<style scoped src="./registration-form.css"></style>

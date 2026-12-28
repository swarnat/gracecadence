<script setup lang="ts">
import type {
  RegistrationAnswers,
  RegistrationQuestions,
} from "../registration-entries";
import EventFieldInputs from "./EventFieldInputs.vue";

/** What an offer asks about one participant. */
const answers = defineModel<RegistrationAnswers>({ required: true });
defineProps<{
  questions: RegistrationQuestions;
  /** Whether the birth date is not on record yet. */
  unrecorded?: boolean;
}>();
</script>

<template>
  <label
    v-if="
      unrecorded && (questions.minAge !== null || questions.maxAge !== null)
    "
    class="field"
    >{{ $t("guest.birthDate") }}
    <input v-model="answers.birthDate" type="date" required />
  </label>
  <label v-if="questions.roles.length > 1" class="field"
    >{{ $t("registrations.role") }}
    <select v-model="answers.roleId" required>
      <option value="">{{ $t("common.choose") }}</option>
      <option v-for="role in questions.roles" :key="role.id" :value="role.id">
        {{ role.name }}
      </option>
    </select>
  </label>
  <EventFieldInputs v-model="answers.values" :fields="questions.fields" />
</template>

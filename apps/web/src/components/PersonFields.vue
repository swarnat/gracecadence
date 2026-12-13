<script setup lang="ts">
import type { PersonField } from "@gemeinde/contracts/people";
const form = defineModel<Partial<Record<PersonField, string | null>>>({
  required: true,
});
defineProps<{
  fields: PersonField[];
  campuses: { id: string; name: string }[];
  statuses: { id: string; name: string }[];
}>();
</script>

<template>
  <div class="fields">
    <label v-for="field in fields" :key="field" class="field">
      {{ $t("person." + field) }}
      <select
        v-if="field === 'campusId' || field === 'statusId'"
        v-model="form[field]"
      >
        <option :value="null">{{ $t("common.none") }}</option>
        <option
          v-for="item in field === 'campusId' ? campuses : statuses"
          :key="item.id"
          :value="item.id"
        >
          {{ item.name }}
        </option>
      </select>
      <textarea
        v-else-if="field === 'leaderNote' || field === 'officeNote'"
        v-model="form[field]"
        maxlength="10000"
      />
      <input
        v-else
        v-model="form[field]"
        :type="
          field === 'birthDate' ? 'date' : field === 'email' ? 'email' : 'text'
        "
        :required="field === 'firstName' || field === 'lastName'"
      />
    </label>
  </div>
</template>

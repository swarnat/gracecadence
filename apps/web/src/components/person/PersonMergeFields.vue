<script setup lang="ts">
import { type PersonField, personFields } from "@gemeinde/contracts/people";
import { keysOf } from "@gemeinde/foundation";
import { computed } from "vue";
import { displayField } from "../../person-display";
import type { Directory, Person, PersonDetail } from "../../types";

const props = defineProps<{
  person: PersonDetail;
  people: Person[];
  title?: string;
  directory?: Directory;
}>();
const sourceId = defineModel<string>("sourceId", { required: true });
const selected = defineModel<PersonField[]>("selected", { required: true });
const fields = keysOf(personFields);
const source = computed(() =>
  props.people.find((item) => item.id === sourceId.value),
);
const conflicts = computed(() =>
  source.value
    ? fields.filter((field) => source.value?.[field] !== props.person[field])
    : [],
);
const display = (row: Person | undefined, field: PersonField) =>
  displayField(props.directory, row, field) || "—";
</script>

<template>
  <h2>{{ $t("person.merge") }}</h2>
  <p>{{ $t("person.mergeHelp") }}</p>
  <p>
    <strong>{{ $t("person.keep") }}</strong> · {{ title }}
  </p>
  <label class="field"
    >{{ $t("person.source") }}
    <select v-model="sourceId" required @change="selected = []">
      <option value="">{{ $t("common.choose") }}</option>
      <option v-for="item in people" :key="item.id" :value="item.id">
        {{ item.firstName }} {{ item.lastName }}
      </option>
    </select>
  </label>
  <div v-if="source" class="table-scroll">
    <table>
      <thead>
        <tr>
          <th>{{ $t("access.field") }}</th>
          <th>{{ $t("person.keep") }}</th>
          <th>{{ $t("person.source") }}</th>
          <th>{{ $t("person.select") }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="field in conflicts" :key="field">
          <td>{{ $t("person." + field) }}</td>
          <td>{{ display(person, field) }}</td>
          <td>{{ display(source, field) }}</td>
          <td>
            <input
              v-model="selected"
              type="checkbox"
              :aria-label="$t('person.select') + ' ' + $t('person.' + field)"
              :value="field"
            />
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import SearchSelect from "../SearchSelect.vue";
import { personChoices } from "../../option-search";
import { type PersonField, personFields } from "@gemeinde/contracts/people";
import { keysOf } from "@gemeinde/foundation";
import { computed, ref, watch } from "vue";
import { api, result } from "../../api";
import { useLatest } from "../../latest";
import { displayField } from "../../person-display";
import type { Directory, Person, PersonDetail, PersonLabel } from "../../types";

const props = defineProps<{
  person: PersonDetail;
  people: PersonLabel[];
  title?: string;
  directory?: Directory;
  run: (callback: () => Promise<void>) => Promise<void>;
}>();
const sourceId = defineModel<string>("sourceId", { required: true });
const selected = defineModel<PersonField[]>("selected", { required: true });
const fields = keysOf(personFields);
const source = ref<PersonDetail>();
const latest = useLatest((signal, id: string) =>
  result(api.GET("/api/people/{id}", { params: { path: { id } }, signal })),
);
watch(sourceId, (id) => {
  selected.value = [];
  source.value = undefined;
  latest.abort();
  if (!id) return;
  void props.run(async () => {
    try {
      source.value = (await latest.run(id)) ?? source.value;
    } catch (error) {
      // Nobody merges a person whose data did not appear.
      sourceId.value = "";
      throw error;
    }
  });
});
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
  <SearchSelect
    v-model="sourceId"
    :label="$t('person.source')"
    :choices="personChoices(people)"
    required
  />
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

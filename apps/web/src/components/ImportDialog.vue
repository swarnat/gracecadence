<script setup lang="ts">
import { keysOf } from "@gemeinde/foundation";
import { computed, ref } from "vue";
import { dto, personFields, type PersonField } from "@gemeinde/shared";
import { api, result } from "../api";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import type { ImportPreview } from "../types";

const emit = defineEmits<{ saved: []; cancel: [] }>();
const fields = keysOf(personFields);
const csv = ref("");
const mapping = ref<Partial<Record<PersonField, string>>>({});
const preview = ref<ImportPreview>();
const applied = ref("");
const selected = ref<number[]>([]);
const { run, error, busy } = useTask();
const snapshot = computed(() => JSON.stringify([csv.value, mapping.value]));
const ready = computed(() => applied.value === snapshot.value);

function pick(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0];
  if (file)
    void run(async () => {
      csv.value = await file.text();
    });
}
function inspect() {
  return run(async () => {
    const source = csv.value;
    const requested = snapshot.value;
    const inspectMapping = () =>
      result(
        api.POST("/api/people/import/preview", {
          body: { csv: source, mapping: { ...mapping.value } },
        }),
      );
    let inspected = await inspectMapping();
    if (requested !== snapshot.value) return;
    if (!Object.keys(mapping.value).length) {
      for (const field of fields) {
        const header = inspected.headers.find(
          (header) => header.toLowerCase() === field.toLowerCase(),
        );
        if (header) mapping.value[field] = header;
      }
      if (Object.keys(mapping.value).length) {
        const mapped = snapshot.value;
        inspected = await inspectMapping();
        if (mapped !== snapshot.value) return;
      }
    }
    preview.value = inspected;
    applied.value = snapshot.value;
    selected.value = inspected.rows
      .filter((row) => row.valid && !row.duplicates.length)
      .map((row) => row.row);
  });
}
function save() {
  return run(async () => {
    const body = dto.importCommit.parse({
      csv: csv.value,
      mapping: mapping.value,
      rows: selected.value,
    });
    await result(api.POST("/api/people/import", { body }));
    emit("saved");
  });
}
</script>

<template>
  <q-card class="dialog-panel stack">
    <h2>{{ $t("person.import") }}</h2>
    <Feedback :error="error" :busy="busy" />
    <label class="field"
      >{{ $t("person.csvFile") }}
      <input type="file" accept=".csv,text/csv" @change="pick"
    /></label>
    <label class="field"
      >{{ $t("person.csv") }} <textarea v-model="csv" maxlength="500000" />
    </label>
    <template v-if="preview">
      <h3>{{ $t("person.mapping") }}</h3>
      <div class="fields">
        <label v-for="field in fields" :key="field" class="field"
          >{{ $t("person." + field) }}
          <select v-model="mapping[field]">
            <option value="">{{ $t("common.none") }}</option>
            <option
              v-for="header in preview.headers"
              :key="header"
              :value="header"
            >
              {{ header }}
            </option>
          </select>
        </label>
      </div>
    </template>
    <div>
      <q-btn
        outline
        no-caps
        color="primary"
        :disable="busy || !csv"
        :label="$t('person.preview')"
        @click="inspect"
      />
    </div>
    <div v-if="preview && ready" class="table-scroll">
      <table>
        <thead>
          <tr>
            <th>{{ $t("person.select") }}</th>
            <th>{{ $t("person.row") }}</th>
            <th>{{ $t("common.name") }}</th>
            <th>{{ $t("person.email") }}</th>
            <th>{{ $t("person.duplicate") }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in preview.rows" :key="row.row">
            <td>
              <input
                v-model="selected"
                type="checkbox"
                :aria-label="$t('person.select') + ' ' + row.row"
                :value="row.row"
                :disabled="!row.valid"
              />
            </td>
            <td>{{ row.row }}</td>
            <td>{{ row.values.firstName }} {{ row.values.lastName }}</td>
            <td>{{ row.values.email }}</td>
            <td>
              {{
                row.valid ? row.duplicates.join(", ") : $t("person.invalidRow")
              }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="actions">
      <q-btn
        color="primary"
        no-caps
        :disable="busy || !ready || !selected.length"
        :label="$t('person.import')"
        @click="save"
      />
      <q-btn
        flat
        no-caps
        :label="$t('common.cancel')"
        @click="emit('cancel')"
      />
    </div>
  </q-card>
</template>

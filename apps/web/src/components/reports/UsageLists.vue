<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result, saveDownload } from "../../api";
import { formatMonth, formatNumber } from "../../date";
import { useLatest } from "../../latest";
import { useTask } from "../../task";
import type { UsageList, UsageReport } from "../../types";
import Feedback from "../Feedback.vue";

/** How often songs and how long resources were used, one table each. */
const props = defineProps<{
  filter: { from: string; to: string; campusId?: string };
}>();
const report = ref<UsageReport>();
const { run, busy, error } = useTask();
const loading = useLatest((signal) =>
  result(
    api.GET("/api/reports/usage", { params: { query: props.filter }, signal }),
  ),
);
watch(
  () => props.filter,
  () =>
    void run(async () => {
      report.value = (await loading.run()) ?? report.value;
    }),
  { immediate: true },
);

const exportCsv = ({ key, label }: UsageList) =>
  run(async () => {
    const text = await result(
      api.GET("/api/reports/usage/{list}/export.csv", {
        params: { path: { list: key }, query: props.filter },
        parseAs: "text",
      }),
    );
    saveDownload(
      new Blob([text], { type: "text/csv;charset=utf-8" }),
      label.toLowerCase().replaceAll(" ", "-") + ".csv",
    );
  });
</script>

<template>
  <Feedback :busy="busy" :error="error" />
  <section
    v-for="list in report?.lists"
    :key="list.key"
    class="panel stack"
    :aria-label="list.label"
  >
    <div class="toolbar">
      <h2>{{ list.label }}</h2>
      <q-btn
        v-if="list.rows.length"
        class="no-print"
        outline
        color="primary"
        no-caps
        :label="$t('reports.exportList', { name: list.label })"
        :disable="busy"
        @click="exportCsv(list)"
      />
    </div>
    <p class="hint">{{ list.rule }}</p>
    <p v-if="!list.rows.length" class="muted">{{ $t("reports.unused") }}</p>
    <div v-else class="table-scroll">
      <table :aria-label="list.label">
        <thead>
          <tr>
            <th v-for="column in list.columns" :key="column" scope="col">
              {{ column }}
            </th>
            <template v-if="report && report.months.length > 1">
              <th
                v-for="month in report.months"
                :key="month"
                scope="col"
                class="number"
              >
                {{ formatMonth(month + "-01") }}
              </th>
            </template>
            <th scope="col" class="number">{{ list.unit }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in list.rows" :key="row.id">
            <td v-for="(text, index) in row.texts" :key="index">{{ text }}</td>
            <template v-if="row.months.length > 1">
              <td
                v-for="(value, index) in row.months"
                :key="index"
                class="number"
              >
                {{ formatNumber(value) }}
              </td>
            </template>
            <td class="number">{{ formatNumber(row.total) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>

<style scoped>
.number {
  text-align: right;
  white-space: nowrap;
}
.hint {
  max-width: 60ch;
  font: var(--type-caption);
}
</style>

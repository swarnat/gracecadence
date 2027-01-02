<script setup lang="ts">
import { formatMonth, formatNumber } from "../../date";
import type { ReportMetric } from "../../types";

defineProps<{ label: string; months: string[]; metrics: ReportMetric[] }>();

/** Length of the bar compared with the largest month of the metric. */
const share = (metric: ReportMetric, value: number | null) => {
  const largest = Math.max(1, ...metric.months.map((month) => month ?? 0));
  return `${Math.round(((value ?? 0) / largest) * 100)}%`;
};
</script>

<template>
  <div class="table-scroll">
    <table :aria-label="label">
      <thead>
        <tr>
          <th scope="col">{{ $t("reports.month") }}</th>
          <th v-for="metric in metrics" :key="metric.key" scope="col">
            {{ metric.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(month, index) in months" :key="month">
          <th scope="row">{{ formatMonth(month + "-01") }}</th>
          <td v-for="metric in metrics" :key="metric.key">
            {{
              metric.months[index] == null
                ? $t("reports.unknown")
                : formatNumber(metric.months[index])
            }}
            <div
              class="bar"
              :style="{ width: share(metric, metric.months[index] ?? null) }"
            ></div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
tbody th {
  white-space: nowrap;
}
td {
  min-width: 90px;
}
.bar {
  height: 6px;
  margin-top: var(--space-1);
  border-radius: var(--radius-full);
  background: var(--primary);
}
</style>

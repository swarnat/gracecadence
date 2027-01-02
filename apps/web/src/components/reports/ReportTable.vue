<script setup lang="ts">
import { shownValue as shown } from "../../report-values";
import type { Report, ReportMetric } from "../../types";

defineProps<{
  /** Names the table for screen readers. */
  label: string;
  campuses: Report["campuses"];
  metrics: ReportMetric[];
}>();
</script>

<template>
  <div class="table-scroll">
    <table :aria-label="label">
      <thead>
        <tr>
          <th scope="col">{{ $t("reports.metric") }}</th>
          <template v-if="campuses.length > 1">
            <th
              v-for="campus in campuses"
              :key="campus.id ?? ''"
              scope="col"
              class="number"
            >
              {{ campus.name }}
            </th>
          </template>
          <th scope="col" class="number">{{ $t("reports.total") }}</th>
          <th scope="col" class="number">{{ $t("reports.previous") }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="metric in metrics" :key="metric.key">
          <th scope="row">
            {{ metric.label }}
            <span v-if="metric.provisional" class="muted">
              ({{ $t("reports.provisional") }})
            </span>
            <p class="hint">{{ metric.rule }}</p>
            <p v-if="metric.recorded?.expected" class="hint">
              {{ $t("reports.recorded", metric.recorded) }}
              <template v-if="metric.average !== null">
                ·
                {{
                  $t("reports.average", {
                    value: shown(metric, metric.average),
                  })
                }}
              </template>
            </p>
            <details v-if="metric.parts.length">
              <summary>{{ $t("reports.parts") }}</summary>
              <ul>
                <li v-for="part in metric.parts" :key="part.name">
                  {{ part.name }}: {{ shown(metric, part.value) }}
                </li>
              </ul>
            </details>
          </th>
          <template v-if="campuses.length > 1">
            <td
              v-for="(value, index) in metric.campuses"
              :key="index"
              class="number"
            >
              {{ shown(metric, value) }}
            </td>
          </template>
          <td class="number total">
            {{ shown(metric, metric.total) }}
          </td>
          <td class="number">
            {{ shown(metric, metric.previous) }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.number {
  text-align: right;
  white-space: nowrap;
}
.total {
  font-weight: 700;
}
tbody th {
  min-width: 220px;
}
.hint,
details {
  max-width: 60ch;
  margin: var(--space-1) 0 0;
  font: var(--type-caption);
}
ul {
  margin: var(--space-1) 0 0;
  padding-left: var(--space-4);
}
</style>

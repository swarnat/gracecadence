<script setup lang="ts">
import type { EventTemplateView } from "../../types";
import type { RuleState } from "./schedule-rule";

withDefaults(
  defineProps<{ templates?: EventTemplateView[]; startDate: string }>(),
  { templates: () => [] },
);
const rule = defineModel<RuleState>({ required: true });
const templateId = defineModel<string>("templateId");
const emit = defineEmits<{ template: [] }>();
const weekdayNames = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const ordinals = [1, 2, 3, 4, 5, -1];
</script>

<template>
  <fieldset class="stack series-fields">
    <legend>{{ $t("series.rule") }}</legend>
    <label v-if="templates.length" class="field"
      >{{ $t("templates.select") }}
      <select v-model="templateId" @change="emit('template')">
        <option value="">{{ $t("templates.noTemplate") }}</option>
        <option v-for="entry in templates" :key="entry.id" :value="entry.id">
          {{ entry.name }}
        </option>
      </select>
    </label>
    <div class="fields">
      <label class="field"
        >{{ $t("series.frequency") }}
        <select v-model="rule.frequency">
          <option value="weekly">{{ $t("series.weekly") }}</option>
          <option value="monthly">{{ $t("series.monthly") }}</option>
        </select>
      </label>
      <label class="field"
        >{{ $t("series.interval") }}
        <input
          v-model.number="rule.interval"
          type="number"
          min="1"
          max="52"
          required
        />
      </label>
    </div>
    <div class="actions">
      <label
        v-for="(weekday, index) in weekdayNames"
        :key="weekday"
        class="check"
      >
        <input v-model="rule.weekdays" type="checkbox" :value="index + 1" />
        {{ $t("calendar.wd." + weekday) }}
      </label>
    </div>
    <div v-if="rule.frequency === 'monthly'" class="actions">
      <label v-for="ordinal in ordinals" :key="ordinal" class="check">
        <input v-model="rule.ordinals" type="checkbox" :value="ordinal" />
        {{ ordinal === -1 ? $t("series.last") : ordinal + "." }}
      </label>
    </div>
    <div class="fields">
      <label class="field"
        >{{ $t("series.end") }}
        <select v-model="rule.seriesEnd">
          <option value="open">{{ $t("series.open") }}</option>
          <option value="count">{{ $t("series.byCount") }}</option>
          <option value="date">{{ $t("series.byDate") }}</option>
        </select>
      </label>
      <label v-if="rule.seriesEnd === 'count'" class="field"
        >{{ $t("series.count") }}
        <input
          v-model.number="rule.count"
          type="number"
          min="1"
          max="1000"
          required
        />
      </label>
      <label v-if="rule.seriesEnd === 'date'" class="field"
        >{{ $t("series.until") }}
        <input v-model="rule.until" type="date" :min="startDate" required />
      </label>
    </div>
  </fieldset>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import {
  addDays,
  berlinDay,
  berlinInput,
  dayIndex,
  fromBerlin,
  noon,
} from "../date";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import Feedback from "./Feedback.vue";
import { useTask } from "../task";
import { useSession } from "../session";

type Schedule = z.infer<typeof dto.schedule>;
type EventGroup = z.infer<typeof dto.eventGroup>;
const props = defineProps<{
  item?: Schedule;
  groups?: EventGroup[];
  groupId?: string;
  day: string;
  heading: string;
  saving?: boolean;
  proposed?: z.infer<typeof dto.scheduleInput>;
  recurrence?: boolean;
}>();
const emit = defineEmits<{
  save: [
    data: z.infer<typeof dto.scheduleInput>,
    groupId: string,
    series?: {
      scope?: z.infer<typeof dto.seriesScope>;
      rule?: z.infer<typeof dto.recurrenceInput>;
      templateId?: string;
    },
  ];
  cancel: [];
}>();
const { t } = useI18n();
const session = useSession();
const group = ref(props.groupId ?? props.groups?.[0]?.id ?? "");
const title = ref(props.item?.title ?? "");
const starts = ref(
  props.proposed
    ? berlinInput(props.proposed.startsAt)
    : props.item
      ? berlinInput(props.item.startsAt)
      : props.day + "T10:00",
);
const ends = ref(
  props.proposed
    ? berlinInput(props.proposed.endsAt)
    : props.item
      ? berlinInput(props.item.endsAt)
      : props.day + "T11:00",
);
const venueId = ref(props.item?.venueId ?? "");
const venues = ref<z.infer<typeof dto.venue>[]>([]);
const { run, error, busy } = useTask();
const inputGroup = computed(() => props.groups && !props.item);
const selectedGroup = computed(() =>
  props.groups?.find(({ id }) => id === group.value),
);
/** Where to create the missing venue: the campus of the chosen event group. */
const venueCampusId = computed(() => selectedGroup.value?.campusId);
const canAddVenue = computed(() =>
  venueCampusId.value
    ? session.can("venue.manage", { campusId: venueCampusId.value })
    : session.has("venue.manage"),
);
const canRepeat = computed(
  () => props.recurrence && !props.item && selectedGroup.value?.canCalendarEdit,
);
const repeat = ref(false);
const existingRule = props.item?.recurrenceRule;
const frequency = ref<"weekly" | "monthly">(
  existingRule?.frequency ?? "weekly",
);
const interval = ref(existingRule?.interval ?? 1);
const weekdays = ref<number[]>([...(existingRule?.weekdays ?? [])]);
const ordinals = ref<number[]>([...(existingRule?.ordinals ?? [1])]);
const seriesEnd = ref(
  existingRule?.count !== undefined
    ? "count"
    : existingRule?.until
      ? "date"
      : "open",
);
const count = ref(existingRule?.count ?? 4);
const until = ref(existingRule?.until ?? "");
const scope = ref<z.infer<typeof dto.seriesScope>>("single");
const editRule = computed(
  () => !!existingRule && !props.item.detached && scope.value !== "single",
);
const ruleFields = () => ({
  frequency: frequency.value,
  interval: interval.value,
  weekdays: weekdays.value,
  ordinals: frequency.value === "monthly" ? ordinals.value : undefined,
  count: seriesEnd.value === "count" ? count.value : undefined,
  until: seriesEnd.value === "date" ? until.value : undefined,
});
const initialRuleFields = JSON.stringify(ruleFields());
const templates = ref<z.infer<typeof dto.eventTemplateView>[]>([]);
const templateId = ref("");
const weekdayNames = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

watch(
  group,
  (id, _, onCleanup) => {
    const abort = new AbortController();
    onCleanup(() => abort.abort());
    const isCurrent = () => !abort.signal.aborted;
    void run(async () => {
      if (props.groups && !id) return;
      const available = await result(
        api.GET("/api/venues", {
          params: { query: { eventGroupId: id || undefined } },
        }),
      );
      if (!isCurrent()) return;
      const existing = props.item?.venue;
      if (existing && !available.some((venue) => venue.id === existing.id))
        available.push(existing);
      venues.value = available;
      if (!props.item && !available.some((venue) => venue.id === venueId.value))
        venueId.value = available[0]?.id ?? "";
      templateId.value = "";
      templates.value = [];
      if (canRepeat.value) {
        const available = await result(
          api.GET("/api/event-groups/{id}/templates", {
            params: { path: { id } },
          }),
        );
        if (isCurrent()) templates.value = available;
      }
    });
  },
  { immediate: true },
);

function applyTemplate() {
  const template = templates.value.find(({ id }) => id === templateId.value);
  if (!template) return;
  title.value = template.name;
  venueId.value = template.venueId;
  const start = fromBerlin(starts.value);
  if (start)
    ends.value = berlinInput(
      new Date(+new Date(start) + template.durationMinutes * 60000),
    );
}

function save() {
  if (busy.value || props.saving || !venueId.value) return;
  const unchangedOrParsed = (value: string, original?: string) =>
    original && berlinInput(original) === value ? original : fromBerlin(value);
  const startsAt = unchangedOrParsed(starts.value, props.item?.startsAt);
  const endsAt = unchangedOrParsed(ends.value, props.item?.endsAt);
  if (!startsAt || !endsAt) {
    error.value = t("calendar.timeInvalid");
    return;
  }
  const startDate = starts.value.slice(0, 10);
  const rule =
    (editRule.value && JSON.stringify(ruleFields()) !== initialRuleFields) ||
    (canRepeat.value && (repeat.value || !selectedGroup.value?.canEdit))
      ? {
          frequency: frequency.value,
          interval: interval.value,
          weekdays: weekdays.value.length
            ? weekdays.value
            : [dayIndex(startDate) + 1],
          ordinals: frequency.value === "monthly" ? ordinals.value : undefined,
          startDate:
            existingRule && scope.value === "all"
              ? addDays(
                  existingRule.startDate,
                  Math.round(
                    (+noon(startDate) - +noon(berlinDay(props.item.startsAt))) /
                      86400000,
                  ),
                )
              : startDate,
          localTime: starts.value.slice(11, 16),
          durationMinutes: (+new Date(endsAt) - +new Date(startsAt)) / 60000,
          count: seriesEnd.value === "count" ? count.value : undefined,
          until: seriesEnd.value === "date" ? until.value : undefined,
        }
      : undefined;
  emit(
    "save",
    { title: title.value, venueId: venueId.value, startsAt, endsAt },
    group.value,
    props.item?.seriesId
      ? {
          scope: scope.value,
          ...(scope.value !== "single" && rule ? { rule } : {}),
        }
      : rule
        ? { rule, templateId: templateId.value || undefined }
        : undefined,
  );
}
</script>

<template>
  <form class="stack" @submit.prevent="save">
    <h2>{{ heading }}</h2>
    <Feedback :error="error" :busy="busy" />
    <label class="field"
      >{{ $t("calendar.titleField") }}
      <input v-model="title" maxlength="150" required
    /></label>
    <label v-if="inputGroup" class="field"
      >{{ $t("calendar.group") }}
      <select v-model="group" required>
        <option
          v-for="itemGroup in groups"
          :key="itemGroup.id"
          :value="itemGroup.id"
        >
          {{ itemGroup.name }}
        </option>
      </select>
    </label>
    <div class="fields">
      <label class="field"
        >{{ $t("calendar.begins") }}
        <input v-model="starts" type="datetime-local" required
      /></label>
      <label class="field"
        >{{ $t("calendar.ends") }}
        <input v-model="ends" type="datetime-local" required
      /></label>
    </div>
    <label class="field"
      >{{ $t("calendar.venue") }}
      <select v-model="venueId" :aria-label="$t('calendar.venue')" required>
        <option v-for="venue in venues" :key="venue.id" :value="venue.id">
          {{ venue.name
          }}{{ venue.archivedAt ? " (" + $t("common.archived") + ")" : "" }}
        </option>
      </select>
    </label>
    <p v-if="!busy && !venues.length" class="venue-missing">
      {{ $t("calendar.noVenue") }}
      <RouterLink
        v-if="canAddVenue"
        class="go-to"
        :to="{
          path: '/verwaltung',
          query: { bereich: 'orte', standort: venueCampusId },
        }"
        :title="$t('calendar.addVenue')"
      >
        {{ $t("calendar.addVenue") }}
        <svg
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </RouterLink>
      <template v-else>{{ $t("calendar.askForVenue") }}</template>
    </p>
    <label v-if="canRepeat && selectedGroup?.canEdit" class="check">
      <input v-model="repeat" type="checkbox" /> {{ $t("series.repeat") }}
    </label>
    <fieldset
      v-if="editRule || (canRepeat && (repeat || !selectedGroup?.canEdit))"
      class="stack series-fields"
    >
      <legend>{{ $t("series.rule") }}</legend>
      <label v-if="templates.length" class="field"
        >{{ $t("templates.select") }}
        <select v-model="templateId" @change="applyTemplate">
          <option value="">{{ $t("templates.noTemplate") }}</option>
          <option v-for="entry in templates" :key="entry.id" :value="entry.id">
            {{ entry.name }}
          </option>
        </select>
      </label>
      <div class="fields">
        <label class="field"
          >{{ $t("series.frequency") }}
          <select v-model="frequency">
            <option value="weekly">{{ $t("series.weekly") }}</option>
            <option value="monthly">{{ $t("series.monthly") }}</option>
          </select>
        </label>
        <label class="field"
          >{{ $t("series.interval") }}
          <input
            v-model.number="interval"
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
          <input v-model="weekdays" type="checkbox" :value="index + 1" />
          {{ $t("calendar.wd." + weekday) }}
        </label>
      </div>
      <div v-if="frequency === 'monthly'" class="actions">
        <label
          v-for="ordinal in [1, 2, 3, 4, 5, -1]"
          :key="ordinal"
          class="check"
        >
          <input v-model="ordinals" type="checkbox" :value="ordinal" />
          {{ ordinal === -1 ? $t("series.last") : ordinal + "." }}
        </label>
      </div>
      <div class="fields">
        <label class="field"
          >{{ $t("series.end") }}
          <select v-model="seriesEnd">
            <option value="open">{{ $t("series.open") }}</option>
            <option value="count">{{ $t("series.byCount") }}</option>
            <option value="date">{{ $t("series.byDate") }}</option>
          </select>
        </label>
        <label v-if="seriesEnd === 'count'" class="field"
          >{{ $t("series.count") }}
          <input
            v-model.number="count"
            type="number"
            min="1"
            max="1000"
            required
          />
        </label>
        <label v-if="seriesEnd === 'date'" class="field"
          >{{ $t("series.until") }}
          <input
            v-model="until"
            type="date"
            :min="starts.slice(0, 10)"
            required
          />
        </label>
      </div>
    </fieldset>
    <label v-if="item?.seriesId && !item.detached" class="field"
      >{{ $t("series.scope") }}
      <select v-model="scope">
        <option value="single">{{ $t("series.single") }}</option>
        <option value="following">{{ $t("series.following") }}</option>
        <option value="all">{{ $t("series.all") }}</option>
      </select>
    </label>
    <div class="actions">
      <q-btn
        color="primary"
        type="submit"
        no-caps
        :disable="busy || saving || !venueId"
        :label="$t('common.save')"
      />
      <q-btn
        flat
        no-caps
        :label="$t('common.cancel')"
        @click="emit('cancel')"
      />
    </div>
  </form>
</template>

<style scoped>
.venue-missing {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--warning-soft);
  color: var(--warning);
  font: var(--type-small);
}
.go-to {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--primary);
  font-weight: 600;
  text-decoration: none;
}
.go-to:hover {
  text-decoration: underline;
  text-underline-offset: 2px;
}
</style>

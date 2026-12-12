<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { berlinInput, fromBerlin } from "../date";
import { useLatest } from "../latest";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import RecurrenceFields from "./calendar/RecurrenceFields.vue";
import VenueMissing from "./calendar/VenueMissing.vue";
import {
  buildRule,
  initialRule,
  ruleFingerprint,
} from "./calendar/schedule-rule";
import { useTask } from "../task";
import { useSession } from "../session";
import type {
  EventGroup,
  EventTemplateView,
  RecurrenceInput,
  Schedule,
  ScheduleInput,
  SeriesScope,
  Venue,
} from "../types";
const props = defineProps<{
  item?: Schedule;
  groups?: EventGroup[];
  groupId?: string;
  day: string;
  heading: string;
  saving?: boolean;
  proposed?: ScheduleInput;
  recurrence?: boolean;
}>();
const emit = defineEmits<{
  save: [
    data: ScheduleInput,
    groupId: string,
    series?: {
      scope?: SeriesScope;
      rule?: RecurrenceInput;
      templateId?: string;
    },
  ];
  cancel: [];
}>();
const { t } = useI18n();
const session = useSession();
const minuteMs = 60000;
const inputFor = (instant: string | undefined, fallback: string) =>
  instant ? berlinInput(instant) : fallback;
const group = ref(props.groupId ?? props.groups?.[0]?.id ?? "");
const title = ref(props.item?.title ?? "");
const starts = ref(
  inputFor(
    props.proposed?.startsAt ?? props.item?.startsAt,
    props.day + "T10:00",
  ),
);
const ends = ref(
  inputFor(props.proposed?.endsAt ?? props.item?.endsAt, props.day + "T11:00"),
);
const venueId = ref(props.item?.venueId ?? "");
const venues = ref<Venue[]>([]);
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
const rule = reactive(initialRule(existingRule));
const initialFingerprint = ruleFingerprint(rule);
const scope = ref<SeriesScope>("single");
const editRule = computed(
  () => !!existingRule && !props.item.detached && scope.value !== "single",
);
const newRule = computed(
  () => !!canRepeat.value && (repeat.value || !selectedGroup.value?.canEdit),
);
const templates = ref<EventTemplateView[]>([]);
const templateId = ref("");

const latestOptions = useLatest(async (signal, id: string) => {
  const available = await result(
    api.GET("/api/venues", {
      params: { query: { eventGroupId: id || undefined } },
      signal,
    }),
  );
  const options = canRepeat.value
    ? await result(
        api.GET("/api/event-groups/{id}/templates", {
          params: { path: { id } },
          signal,
        }),
      )
    : [];
  return { available, options };
});

watch(
  group,
  (id) =>
    void run(async () => {
      if (props.groups && !id) return;
      const loaded = await latestOptions.run(id);
      if (!loaded) return;
      const { available, options } = loaded;
      const existing = props.item?.venue;
      if (existing && !available.some((venue) => venue.id === existing.id))
        available.push(existing);
      venues.value = available;
      if (!props.item && !available.some((venue) => venue.id === venueId.value))
        venueId.value = available[0]?.id ?? "";
      templateId.value = "";
      templates.value = options;
    }),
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
      new Date(+new Date(start) + template.durationMinutes * minuteMs),
    );
}

function seriesOptions(changed?: RecurrenceInput) {
  if (props.item?.seriesId)
    return {
      scope: scope.value,
      ...(scope.value !== "single" && changed ? { rule: changed } : {}),
    };
  return changed
    ? { rule: changed, templateId: templateId.value || undefined }
    : undefined;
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
  const ruleChanged =
    editRule.value && ruleFingerprint(rule) !== initialFingerprint;
  const series = existingRule
    ? { item: props.item, rule: existingRule, scope: scope.value }
    : undefined;
  const changed =
    ruleChanged || newRule.value
      ? buildRule(rule, { starts: starts.value, startsAt, endsAt }, series)
      : undefined;
  emit(
    "save",
    { title: title.value, venueId: venueId.value, startsAt, endsAt },
    group.value,
    seriesOptions(changed),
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
    <VenueMissing
      v-if="!busy && !venues.length"
      :can-add="canAddVenue"
      :campus-id="venueCampusId"
    />
    <label v-if="canRepeat && selectedGroup?.canEdit" class="check">
      <input v-model="repeat" type="checkbox" /> {{ $t("series.repeat") }}
    </label>
    <RecurrenceFields
      v-if="editRule || newRule"
      v-model="rule"
      v-model:template-id="templateId"
      :templates="templates"
      :start-date="starts.slice(0, 10)"
      @template="applyTemplate"
    />
    <label v-if="item?.seriesId && !item.detached" class="field"
      >{{ $t("series.scope") }}
      <select v-model="scope">
        <option value="single">{{ $t("series.single") }}</option>
        <option value="following">{{ $t("series.following") }}</option>
        <option value="all">{{ $t("series.all") }}</option>
      </select>
    </label>
    <FormActions
      :label="$t('common.save')"
      :disabled="busy || saving || !venueId"
      cancelable
      @cancel="emit('cancel')"
    />
  </form>
</template>

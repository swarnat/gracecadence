<script setup lang="ts">
import { calendarPermissions } from "@gemeinde/contracts/access";
import { computed, reactive, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import {
  addDays,
  berlinDay,
  berlinInput,
  berlinMidnight,
  fromBerlin,
} from "../../date";
import { useLatest } from "../../latest";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type {
  Meeting,
  MeetingGroup,
  MeetingInput,
  MeetingScope,
} from "../../types";
import RecurrenceFields from "../calendar/RecurrenceFields.vue";
import {
  buildRule,
  initialRule,
  ruleFingerprint,
} from "../calendar/schedule-rule";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import { useMeetingArchive } from "./meeting-archive";
import MeetingResources from "./MeetingResources.vue";

/** Creates or changes one meeting of a group, or a series of them. */
const props = defineProps<{
  group: MeetingGroup;
  /** Groups to choose from for a new meeting. */
  groups?: MeetingGroup[];
  /** The meeting to change; a new one without it. */
  meeting?: Meeting;
  /** Times to suggest, for example after moving the meeting in the calendar. */
  proposed?: { startsAt: string; endsAt: string };
}>();
const emit = defineEmits<{ saved: []; close: [] }>();
const { t } = useI18n();
const session = useSession();
const { run, busy, error } = useTask();

const eveningStart = "T19:00";
const eveningEnd = "T21:00";
const existingRule = props.meeting?.rule ?? null;
const times = props.proposed ?? props.meeting;
const draft = reactive({
  title: props.meeting?.title ?? props.group.name,
  location: props.meeting?.location ?? "",
  starts: times ? berlinInput(times.startsAt) : berlinDay() + eveningStart,
  ends: times ? berlinInput(times.endsAt) : berlinDay() + eveningEnd,
  eventId: props.meeting?.event?.id ?? "",
});
const resourceIds = ref(props.meeting?.resources.map(({ id }) => id) ?? []);
/** Fills in the chosen room, but never replaces a place somebody entered. */
function suggestPlace(room: string, chosen: boolean) {
  if (chosen) draft.location ||= room;
  else if (draft.location === room) draft.location = "";
}
const groupId = ref(props.group.id);
/** The suggested title follows the group until somebody changes it. */
watch(groupId, (id, previous) => {
  const nameOf = (wanted: string) =>
    props.groups?.find((group) => group.id === wanted)?.name;
  if (draft.title === nameOf(previous)) draft.title = nameOf(id) ?? "";
});
const repeat = ref(false);
const scope = ref<MeetingScope>("single");
const rule = reactive(initialRule(existingRule));
const initialFingerprint = ruleFingerprint(rule);
/** Only a planned meeting that nobody changed on its own stands for its series. */
const canChangeSeries = computed(
  () =>
    !!props.meeting &&
    !!existingRule &&
    new Date(props.meeting.startsAt) > new Date(),
);
const wholeSeries = computed(() =>
  props.meeting ? scope.value === "all" : repeat.value,
);

type EventOption = { id: string; title: string };
const events = ref<EventOption[]>([]);
const eventsOfDay = useLatest((signal, day: string) =>
  result(
    api.GET("/api/events", {
      params: {
        query: {
          from: berlinMidnight(day),
          to: berlinMidnight(addDays(day, 1)),
        },
      },
      signal,
    }),
  ),
);
/** The linked event stays selectable on other days and without rights. */
const eventOptions = computed(() => {
  const linked = props.meeting?.event;
  if (!linked || events.value.some(({ id }) => id === linked.id))
    return events.value;
  return [
    { id: linked.id, title: linked.title ?? t("meetings.hiddenEvent") },
    ...events.value,
  ];
});
watch(
  () => draft.starts.slice(0, 10),
  (day) => {
    if (!day || !session.hasAny(calendarPermissions)) return;
    void run(async () => {
      const found = await eventsOfDay.run(day);
      if (!found) return;
      events.value = found.map(({ id, appointment }) => ({
        id,
        title: appointment.title,
      }));
      if (!eventOptions.value.some(({ id }) => id === draft.eventId))
        draft.eventId = "";
    });
  },
  { immediate: true },
);
let previousStart = draft.starts;
/** Keeps the length of the meeting when its start moves. */
function moveEnd() {
  const [from, to, end] = [previousStart, draft.starts, draft.ends].map(
    fromBerlin,
  );
  if (!from || !to || !end) return;
  draft.ends = berlinInput(
    new Date(+new Date(end) + +new Date(to) - +new Date(from)),
  );
  previousStart = draft.starts;
}
/** A meeting during an event usually lasts as long as the event. */
async function takeEventTimes() {
  await run(async () => {
    const found = await eventsOfDay.run(draft.starts.slice(0, 10));
    const appointment = found?.find(
      ({ id }) => id === draft.eventId,
    )?.appointment;
    if (!appointment) return;
    draft.starts = berlinInput(appointment.startsAt);
    draft.ends = berlinInput(appointment.endsAt);
    previousStart = draft.starts;
  });
}

function changedRule(startsAt: string, endsAt: string) {
  if (!wholeSeries.value) return undefined;
  if (props.meeting && ruleFingerprint(rule) === initialFingerprint)
    return undefined;
  return buildRule(
    rule,
    { starts: draft.starts, startsAt, endsAt },
    props.meeting && existingRule
      ? { item: props.meeting, rule: existingRule, scope: "all" }
      : undefined,
  );
}
/** What the resources are checked for before saving. */
const planned = computed(() => {
  const startsAt = fromBerlin(draft.starts);
  const endsAt = fromBerlin(draft.ends);
  if (!startsAt || !endsAt || startsAt >= endsAt) return undefined;
  return {
    meetingId: props.meeting?.id,
    scope: scope.value,
    startsAt,
    endsAt,
    rule: changedRule(startsAt, endsAt),
  };
});
async function send(body: MeetingInput) {
  if (props.meeting)
    await result(
      api.PATCH("/api/meetings/{id}", {
        params: { path: { id: props.meeting.id } },
        body: {
          ...body,
          scope: scope.value,
          revision: props.meeting.revision,
        },
      }),
    );
  else
    await result(
      api.POST("/api/groups/{id}/meetings", {
        params: { path: { id: groupId.value } },
        body,
      }),
    );
  emit("saved");
}
function save() {
  const startsAt = fromBerlin(draft.starts);
  const endsAt = fromBerlin(draft.ends);
  if (!startsAt || !endsAt) {
    error.value = t("calendar.timeInvalid");
    return;
  }
  return run(() =>
    send({
      title: draft.title,
      location: draft.location,
      startsAt,
      endsAt,
      eventId: wholeSeries.value ? null : draft.eventId || null,
      rule: changedRule(startsAt, endsAt),
      resourceIds: session.modules?.resources ? resourceIds.value : undefined,
    }),
  );
}
const archive = useMeetingArchive(run, () => emit("saved"));
</script>

<template>
  <q-dialog model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(meeting ? "meetings.edit" : "meetings.new") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label v-if="canChangeSeries && !meeting?.detached" class="field"
          >{{ $t("meetings.scope") }}
          <select v-model="scope">
            <option value="single">{{ $t("meetings.single") }}</option>
            <option value="all">{{ $t("meetings.all") }}</option>
          </select>
          <small v-if="scope === 'all'">{{ $t("meetings.allHint") }}</small>
        </label>
        <label v-if="groups" class="field"
          >{{ $t("meetings.group") }}
          <select v-model="groupId">
            <option v-for="item in groups" :key="item.id" :value="item.id">
              {{ item.name }}
            </option>
          </select>
        </label>
        <label class="field"
          >{{ $t("meetings.name") }}
          <input v-model="draft.title" maxlength="150" required
        /></label>
        <div class="fields">
          <label class="field"
            >{{ $t("calendar.begins") }}
            <input
              v-model="draft.starts"
              type="datetime-local"
              required
              @change="moveEnd"
          /></label>
          <label class="field"
            >{{ $t("calendar.ends") }}
            <input v-model="draft.ends" type="datetime-local" required
          /></label>
        </div>
        <label class="field"
          >{{ $t("meetings.location") }}
          <input v-model="draft.location" maxlength="300" />
          <small>{{ $t("meetings.locationHint") }}</small>
        </label>
        <MeetingResources
          v-model="resourceIds"
          :booked="meeting?.resources ?? []"
          :planned="planned"
          @room="suggestPlace"
        />
        <label v-if="!meeting" class="check">
          <input v-model="repeat" type="checkbox" /> {{ $t("series.repeat") }}
        </label>
        <RecurrenceFields
          v-if="wholeSeries"
          v-model="rule"
          :start-date="draft.starts.slice(0, 10)"
        />
        <label v-else-if="eventOptions.length" class="field"
          >{{ $t("meetings.event") }}
          <select v-model="draft.eventId" @change="takeEventTimes">
            <option value="">{{ $t("meetings.noEvent") }}</option>
            <option
              v-for="option in eventOptions"
              :key="option.id"
              :value="option.id"
            >
              {{ option.title }}
            </option>
          </select>
        </label>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="emit('close')"
        >
          <q-btn
            v-if="meeting"
            flat
            no-caps
            color="negative"
            :label="$t('meetings.remove')"
            :disable="busy"
            @click="archive(meeting, 'single')"
          />
          <q-btn
            v-if="meeting && canChangeSeries"
            flat
            no-caps
            color="negative"
            :label="$t('meetings.endSeries')"
            :disable="busy"
            @click="archive(meeting, 'all')"
          />
        </FormActions>
      </form>
    </q-card>
  </q-dialog>
</template>

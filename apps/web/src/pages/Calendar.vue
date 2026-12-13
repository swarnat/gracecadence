<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import ScheduleForm from "../components/ScheduleForm.vue";
import EventChangePreview from "../components/EventChangePreview.vue";
import CalendarGrid from "../components/calendar/CalendarGrid.vue";
import CalendarList from "../components/calendar/CalendarList.vue";
import CalendarToolbar from "../components/calendar/CalendarToolbar.vue";
import {
  buildTiles,
  movedSchedule,
  type Tile,
} from "../components/calendar/calendar-tiles";
import { berlinDay, calendarRange, formatDayRange, formatMonth } from "../date";
import { useLatest } from "../latest";
import { useTask } from "../task";
import { eventDataPermissions } from "@gemeinde/contracts/access";
import { useSession } from "../session";
import type {
  Appointment,
  EventDataOverview,
  EventGroup,
  EventItem,
  RecurrenceInput,
  ScheduleInput,
  SeriesScope,
} from "../types";
type SeriesOptions = {
  scope?: SeriesScope;
  rule?: RecurrenceInput;
  templateId?: string;
};
const { t } = useI18n();
const session = useSession();
const router = useRouter();
const route = useRoute();
const anchor = ref(berlinDay());
const month = ref(false);
const listMode = ref(false);
const filter = ref("");
const visibleGroups = ref<string[]>([]);
const showAppointments = ref(true);
const groups = ref<EventGroup[]>([]);
const events = ref<EventItem[]>([]);
const appointments = ref<Appointment[]>([]);
const eventData = ref<EventDataOverview[]>([]);
const overview = computed(
  () => new Map(eventData.value.map((item) => [item.eventId, item.fields])),
);
const dialog = ref<{
  kind: "event" | "appointment";
  day: string;
  tile?: Tile;
  proposed?: ScheduleInput;
}>();
const dialogVisible = computed({
  get: () => !!dialog.value,
  set: (value: boolean) => {
    if (!value) {
      dialog.value = undefined;
      change.value = undefined;
    }
  },
});
const change = ref<{
  schedule: ScheduleInput;
  scope?: SeriesOptions["scope"];
  rule?: SeriesOptions["rule"];
}>();
const { run, error, busy, notice } = useTask();
const range = computed(() => calendarRange(anchor.value, month.value));
const write = computed(() => !session.readOnly);
const editRightLevel = 4;
const canEditSingle = computed(() =>
  session.actor?.rights.some(
    (right) =>
      right.permission === "calendar.edit" &&
      right.level >= editRightLevel &&
      right.scope.kind !== "EVENT_GROUP",
  ),
);
const editableGroups = computed(() =>
  groups.value.filter((group) => group.canEdit || group.canCalendarEdit),
);
const currentFilter = computed(() =>
  editableGroups.value.some((group) => group.id === filter.value)
    ? filter.value
    : undefined,
);
const title = computed(() =>
  month.value
    ? formatMonth(anchor.value)
    : formatDayRange(range.value.first, range.value.last),
);
const tiles = computed(() =>
  buildTiles(events.value, appointments.value, {
    filter: filter.value,
    visibleGroups: visibleGroups.value,
    showAppointments: showAppointments.value,
  }),
);
const dialogHeading = computed(() => {
  if (dialog.value?.tile) return t("common.edit");
  return t(
    dialog.value?.kind === "event"
      ? "calendar.newEvent"
      : "calendar.newAppointment",
  );
});

const latestRange = useLatest((signal) => {
  const query = {
    from: range.value.from,
    to: range.value.to,
    eventGroupId: filter.value || undefined,
  };
  const showData =
    listMode.value &&
    (session.can("settings.manage") || session.hasAny(eventDataPermissions));
  return Promise.all([
    result(api.GET("/api/events", { params: { query }, signal })),
    result(api.GET("/api/appointments", { params: { query }, signal })),
    showData
      ? result(
          api.GET("/api/event-data/overview", { params: { query }, signal }),
        )
      : Promise.resolve([]),
  ]);
});
async function fetchRange() {
  const loaded = await latestRange.run();
  if (!loaded) return;
  [events.value, appointments.value, eventData.value] = loaded;
}
void run(async () => {
  groups.value = await result(api.GET("/api/event-groups"));
  const selectedGroup = groups.value.find(
    (group) => group.id === route.query.eventGroupId,
  );

  visibleGroups.value = groups.value.map((group) => group.id);
  if (selectedGroup) filter.value = selectedGroup.id;
  else await fetchRange();
});
watch([month, anchor, filter, listMode], () => void run(fetchRange));

function openTile(tile: Tile, day: string) {
  dialog.value = { kind: tile.event ? "event" : "appointment", day, tile };
}

function drop(tile: Tile, day: string) {
  if (
    !tile.canEdit ||
    !write.value ||
    day === berlinDay(tile.appointment.startsAt)
  )
    return;
  const body = movedSchedule(tile, day);
  if (!body) {
    error.value = t("calendar.timeInvalid");
    return;
  }
  if (tile.event) {
    dialog.value = { kind: "event", day, tile, proposed: body };
    return;
  }
  return run(async () => {
    const params = { path: { id: tile.id } };
    await result(api.PATCH("/api/appointments/{id}", { params, body }));
    await fetchRange();
  }, "calendar.moved");
}

async function createEvent(
  body: ScheduleInput,
  eventGroupId: string,
  options?: SeriesOptions,
) {
  if (options?.rule) {
    await result(
      api.POST("/api/calendar/series", {
        body: {
          title: body.title,
          venueId: body.venueId,
          eventGroupId,
          rule: options.rule,
          templateId: options.templateId,
        },
      }),
    );
    dialog.value = undefined;
    anchor.value = berlinDay(body.startsAt);
    await fetchRange();
    return;
  }
  const event = await result(
    api.POST("/api/events", { body: { ...body, eventGroupId } }),
  );
  dialog.value = undefined;
  if (event.canOpen) await router.push("/events/" + event.id);
  else await fetchRange();
}

async function saveAppointment(body: ScheduleInput, tile?: Tile) {
  if (tile)
    await result(
      api.PATCH("/api/appointments/{id}", {
        params: { path: { id: tile.id } },
        body,
      }),
    );
  else await result(api.POST("/api/appointments", { body }));
  dialog.value = undefined;
  await fetchRange();
}

const saving = ref(false);
async function save(
  body: ScheduleInput,
  eventGroupId: string,
  options?: SeriesOptions,
) {
  const draft = dialog.value;
  if (!draft || saving.value) return;
  if (draft.kind === "event" && draft.tile) {
    change.value = {
      schedule: body,
      scope: options?.scope,
      rule: options?.rule,
    };
    return;
  }
  saving.value = true;
  try {
    await run(
      () =>
        draft.kind === "event"
          ? createEvent(body, eventGroupId, options)
          : saveAppointment(body, draft.tile),
      "common.saved",
    );
  } finally {
    saving.value = false;
  }
}
function confirmChange(reconfirm: boolean) {
  return run(async () => {
    const tile = dialog.value?.tile;
    const pending = change.value;
    if (!tile || !pending) return;
    const params = { path: { id: tile.id } };
    const expectedRevision = tile.appointment.revision;
    if (tile.appointment.seriesId && pending.scope)
      await result(
        api.PATCH("/api/calendar/series/occurrences/{id}", {
          params,
          body: {
            ...pending,
            scope: pending.scope,
            expectedRevision,
            reconfirm,
          },
        }),
      );
    else
      await result(
        api.PATCH("/api/events/{id}/change", {
          params,
          body: { schedule: pending.schedule, expectedRevision, reconfirm },
        }),
      );
    dialog.value = undefined;
    change.value = undefined;
    await fetchRange();
  }, "calendar.moved");
}
</script>

<template>
  <PageHeading :title="$t('calendar.title')" :summary="$t('calendar.summary')">
    <q-btn
      v-if="write && canEditSingle"
      outline
      color="primary"
      no-caps
      :label="$t('calendar.newAppointment')"
      @click="dialog = { kind: 'appointment', day: anchor }"
    />
    <q-btn
      v-if="write && editableGroups.length"
      color="primary"
      no-caps
      :label="$t('calendar.newEvent')"
      @click="dialog = { kind: 'event', day: anchor }"
    />
  </PageHeading>
  <div class="panel stack">
    <CalendarToolbar
      v-model:anchor="anchor"
      v-model:month="month"
      v-model:list-mode="listMode"
      v-model:filter="filter"
      v-model:visible-groups="visibleGroups"
      v-model:show-appointments="showAppointments"
      :groups="groups"
      :title="title"
    />
    <Feedback v-if="!dialog" :error="error" :busy="busy" :notice="notice" />
    <CalendarList
      v-if="listMode"
      :tiles="tiles"
      :fields="overview"
      :busy="busy"
      :write="write"
      @edit="openTile"
    />
    <CalendarGrid
      v-else
      :days="range.days"
      :tiles="tiles"
      :month="month"
      :anchor="anchor"
      :write="write"
      @edit="openTile"
      @drop="drop"
    />
  </div>
  <q-dialog v-model="dialogVisible">
    <q-card v-if="dialog" class="dialog-panel stack">
      <Feedback :error="error" :busy="busy" />
      <ScheduleForm
        v-show="!change"
        :item="dialog.tile?.appointment"
        :proposed="dialog.proposed"
        :recurrence="dialog.kind === 'event'"
        :saving="saving"
        :day="dialog.day"
        :groups="dialog.kind === 'event' ? editableGroups : undefined"
        :group-id="
          dialog.tile?.event?.eventGroupId ??
          (dialog.kind === 'event' ? currentFilter : undefined)
        "
        :heading="dialogHeading"
        @save="save"
        @cancel="dialog = undefined"
      />
      <EventChangePreview
        v-if="change && dialog.tile"
        :event-id="dialog.tile.id"
        :schedule="change.schedule"
        :scope="change.scope"
        :rule="change.rule"
        :saving="busy"
        @confirm="confirmChange"
        @cancel="change = undefined"
      />
    </q-card>
  </q-dialog>
</template>

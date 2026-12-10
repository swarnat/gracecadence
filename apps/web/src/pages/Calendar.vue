<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { api, result } from "../api";
import EventFieldValues from "../components/EventFieldValues.vue";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import ScheduleForm from "../components/ScheduleForm.vue";
import EventChangePreview from "../components/EventChangePreview.vue";
import {
  addDays,
  berlinDay,
  berlinInput,
  berlinTime,
  calendarRange,
  dateTime,
  berlinMidnight,
  fromBerlin,
  noon,
} from "../date";
import { useTask } from "../task";
import { useSession } from "../session";
import { eventGroupColors, type dto } from "@gemeinde/shared";
import type { z } from "zod";

type Event = z.infer<typeof dto.eventItem>;
type Appointment = z.infer<typeof dto.standalone>;
type Schedule = z.infer<typeof dto.scheduleInput>;
type SeriesOptions = {
  scope?: z.infer<typeof dto.seriesScope>;
  rule?: z.infer<typeof dto.recurrenceInput>;
  templateId?: string;
};
type Tile = {
  id: string;
  appointment: Appointment | Event["appointment"];
  event?: Event;
  canEdit: boolean;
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
const groups = ref<z.infer<typeof dto.eventGroup>[]>([]);
const events = ref<Event[]>([]);
const appointments = ref<Appointment[]>([]);
const eventData = ref<z.infer<typeof dto.eventDataOverview>[]>([]);
const overview = computed(
  () => new Map(eventData.value.map((item) => [item.eventId, item.fields])),
);
const dialog = ref<{
  kind: "event" | "appointment";
  day: string;
  tile?: Tile;
  proposed?: Schedule;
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
const drag = ref<Tile>();
const change = ref<{
  schedule: Schedule;
  scope?: SeriesOptions["scope"];
  rule?: SeriesOptions["rule"];
}>();
const over = ref("");
const { run, error, busy, notice } = useTask();
const range = computed(() => calendarRange(anchor.value, month.value));
const write = computed(() => !session.actor?.simulation);
const canEditSingle = computed(() =>
  session.actor?.rights.some(
    (right) =>
      right.permission === "calendar.edit" &&
      right.level >= 4 &&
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
    ? new Intl.DateTimeFormat("de-DE", {
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).format(noon(anchor.value))
    : new Intl.DateTimeFormat("de-DE", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      }).formatRange(noon(range.value.first), noon(range.value.last)),
);
const weekday = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const tiles = computed<Tile[]>(() =>
  [
    ...events.value
      .filter((event) =>
        filter.value
          ? event.eventGroupId === filter.value
          : visibleGroups.value.includes(event.eventGroupId),
      )
      .map((event) => ({
        id: event.id,
        appointment: event.appointment,
        event,
        canEdit: event.appointment.seriesId
          ? event.canSeriesEdit
          : event.canEdit,
      })),
    ...(showAppointments.value ? appointments.value : []).map(
      (appointment) => ({
        id: appointment.id,
        appointment,
        canEdit: appointment.canEdit,
      }),
    ),
  ].sort((left, right) =>
    left.appointment.startsAt.localeCompare(right.appointment.startsAt),
  ),
);

function forDay(day: string) {
  const start = berlinMidnight(day);
  const end = berlinMidnight(addDays(day, 1));
  return tiles.value.filter(
    (tile) =>
      tile.appointment.startsAt < end && tile.appointment.endsAt > start,
  );
}

let queryVersion = 0;
async function fetchRange() {
  const version = ++queryVersion;
  const query = {
    from: range.value.from,
    to: range.value.to,
    eventGroupId: filter.value || undefined,
  };
  const showData =
    listMode.value &&
    (session.can("settings.manage") ||
      session.has("event.data.read") ||
      session.has("event.data.edit"));
  const [visible, singles, custom] = await Promise.all([
    result(api.GET("/api/events", { params: { query } })),
    result(api.GET("/api/appointments", { params: { query } })),
    showData
      ? result(api.GET("/api/event-data/overview", { params: { query } }))
      : Promise.resolve([]),
  ]);
  if (queryVersion !== version) return;
  events.value = visible;
  appointments.value = singles;
  eventData.value = custom;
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

function navigate(direction: number) {
  if (!month.value) {
    anchor.value = addDays(anchor.value, 7 * direction);
    return;
  }
  const date = noon(anchor.value.slice(0, 7) + "-01");
  date.setUTCMonth(date.getUTCMonth() + direction);
  anchor.value = date.toISOString().slice(0, 10);
}

function drop(day: string) {
  const tile = drag.value;
  drag.value = undefined;
  over.value = "";
  if (
    !tile?.canEdit ||
    !write.value ||
    day === berlinDay(tile.appointment.startsAt)
  )
    return;
  const shift = Math.round(
    (+noon(day) - +noon(berlinDay(tile.appointment.startsAt))) / 86400000,
  );
  const moved = (instant: string) =>
    fromBerlin(
      addDays(berlinDay(instant), shift) + berlinInput(instant).slice(10),
    );
  const startsAt = moved(tile.appointment.startsAt);
  const endsAt = moved(tile.appointment.endsAt);
  if (!startsAt || !endsAt) {
    error.value = t("calendar.timeInvalid");
    return;
  }
  const body = {
    title: tile.appointment.title,
    venueId: tile.appointment.venueId,
    startsAt,
    endsAt,
  };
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

const saving = ref(false);
async function save(
  body: Schedule,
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
    await run(async () => {
      if (draft.kind === "event") {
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
      } else {
        if (draft.tile)
          await result(
            api.PATCH("/api/appointments/{id}", {
              params: { path: { id: draft.tile.id } },
              body,
            }),
          );
        else await result(api.POST("/api/appointments", { body }));
        dialog.value = undefined;
        await fetchRange();
      }
    }, "common.saved");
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
    if (tile.appointment.seriesId && pending.scope)
      await result(
        api.PATCH("/api/calendar/series/occurrences/{id}", {
          params,
          body: {
            ...pending,
            scope: pending.scope,
            expectedRevision: tile.appointment.revision,
            reconfirm,
          },
        }),
      );
    else
      await result(
        api.PATCH("/api/events/{id}/change", {
          params,
          body: {
            schedule: pending.schedule,
            expectedRevision: tile.appointment.revision,
            reconfirm,
          },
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
    <div class="toolbar">
      <div class="actions">
        <q-btn
          outline
          color="primary"
          :aria-label="$t('calendar.previous')"
          label="‹"
          @click="navigate(-1)"
        />
        <q-btn
          outline
          color="primary"
          :aria-label="$t('calendar.next')"
          label="›"
          @click="navigate(1)"
        />
        <q-btn
          flat
          no-caps
          :label="$t('calendar.today')"
          @click="anchor = berlinDay()"
        />
        <h2 class="period">{{ title }}</h2>
      </div>
      <div class="actions">
        <q-btn-toggle
          v-model="month"
          class="segmented-control"
          unelevated
          no-caps
          toggle-color="primary"
          :options="[
            { label: $t('calendar.week'), value: false },
            { label: $t('calendar.month'), value: true },
          ]"
        />
        <q-btn
          outline
          no-caps
          color="primary"
          label="Liste"
          :aria-pressed="listMode"
          @click="listMode = !listMode"
        />
        <select
          v-model="filter"
          class="filter"
          :aria-label="$t('calendar.filter')"
        >
          <option value="">{{ $t("calendar.allGroups") }}</option>
          <option v-for="group in groups" :key="group.id" :value="group.id">
            {{ group.name }}
          </option>
        </select>
      </div>
    </div>
    <details v-if="!filter || groups.length">
      <summary>Kalenderauswahl</summary>
      <div class="actions">
        <template v-for="group in groups" :key="group.id">
          <div v-if="!filter || filter === group.id" class="actions">
            <label v-if="!filter" class="check">
              <input
                v-model="visibleGroups"
                type="checkbox"
                :value="group.id"
              />
              <span
                :style="{ color: eventGroupColors[group.color] }"
                aria-hidden="true"
                >●</span
              >
              {{ group.name }}
            </label>
            <RouterLink
              :to="'/eventgruppen/' + group.id"
              :aria-label="'Übersicht für ' + group.name"
            >
              {{ filter ? group.name : "Übersicht" }}
            </RouterLink>
          </div>
        </template>
        <label v-if="!filter" class="check">
          <input v-model="showAppointments" type="checkbox" />
          {{ $t("calendar.appointments") }}
        </label>
      </div>
    </details>
    <Feedback v-if="!dialog" :error="error" :busy="busy" :notice="notice" />
    <div v-if="listMode" class="stack" aria-label="Terminliste">
      <p v-if="!busy && !tiles.length" class="muted">
        Keine Termine in diesem Zeitraum.
      </p>
      <article
        v-for="tile in tiles"
        :key="tile.id"
        class="calendar-event list-event stack"
        :style="{
          '--event-color':
            tile.event && eventGroupColors[tile.event.eventGroup.color],
        }"
      >
        <div>
          <h3>
            <RouterLink v-if="tile.event?.canOpen" :to="'/events/' + tile.id">{{
              tile.appointment.title
            }}</RouterLink>
            <button
              v-else-if="tile.canEdit && write"
              class="edit-single"
              @click="
                dialog = {
                  kind: tile.event ? 'event' : 'appointment',
                  day: berlinDay(tile.appointment.startsAt),
                  tile,
                }
              "
            >
              {{ tile.appointment.title }}
            </button>
            <template v-else>{{ tile.appointment.title }}</template>
          </h3>
          <p class="small muted">
            {{ dateTime(tile.appointment.startsAt) }} ·
            {{ tile.appointment.venue.name
            }}<template v-if="tile.event">
              · {{ tile.event.eventGroup.name }}</template
            >
          </p>
          <span v-if="tile.appointment.seriesId" class="small muted">{{
            $t(tile.appointment.detached ? "series.detached" : "series.label")
          }}</span>
        </div>
        <EventFieldValues
          v-if="tile.event"
          :fields="overview.get(tile.id) ?? []"
        />
      </article>
    </div>
    <div v-else class="calendar-grid" :class="{ 'month-grid': month }">
      <div v-for="key in weekday" :key="key" class="weekday">
        {{ $t("calendar.wd." + key) }}
      </div>
      <section
        v-for="(day, index) in range.days"
        :key="day"
        class="day"
        :data-date="day"
        :class="{
          today: day === berlinDay(),
          out: month && day.slice(0, 7) !== anchor.slice(0, 7),
          over: over === day,
        }"
        @dragover="drag && ($event.preventDefault(), (over = day))"
        @dragleave="over = ''"
        @drop.prevent="drop(day)"
      >
        <div class="day-heading">
          <span class="mobile-day"
            >{{ $t("calendar.wd." + weekday[index % 7]) }} </span>{{
            Number(day.slice(-2))
          }}
        </div>
        <div
          v-for="tile in forDay(day)"
          :key="tile.id"
          class="calendar-event"
          :class="{ draggable: write && tile.canEdit }"
          :style="{
            '--event-color':
              tile.event && eventGroupColors[tile.event.eventGroup.color],
          }"
          :draggable="write && tile.canEdit"
          @dragstart="
            drag = tile;
            $event.dataTransfer?.setData('text/plain', tile.id);
          "
          @dragend="
            drag = undefined;
            over = '';
          "
        >
          <div class="small">
            <strong>{{ berlinTime(tile.appointment.startsAt) }}</strong> ·
            {{ tile.appointment.venue.name }}
          </div>
          <RouterLink v-if="tile.event?.canOpen" :to="'/events/' + tile.id">{{
            tile.appointment.title
          }}</RouterLink>
          <button
            v-else-if="tile.canEdit && write"
            class="edit-single"
            @click="
              dialog = { kind: tile.event ? 'event' : 'appointment', day, tile }
            "
          >
            {{ tile.appointment.title }}
          </button>
          <strong v-else>{{ tile.appointment.title }}</strong>
          <div v-if="tile.event" class="small muted">
            {{ tile.event.eventGroup.name }}
            <template v-if="tile.appointment.seriesId">
              ·
              <span>{{
                $t(
                  tile.appointment.detached
                    ? "series.detached"
                    : "series.label",
                )
              }}</span></template
            >
          </div>
        </div>
      </section>
    </div>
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
        :heading="
          $t(
            dialog.tile
              ? 'common.edit'
              : dialog.kind === 'event'
                ? 'calendar.newEvent'
                : 'calendar.newAppointment',
          )
        "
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

<style scoped>
.filter {
  width: auto;
  max-width: 100%;
}
.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 1px;
  border: 1px solid var(--line);
  border-radius: var(--radius-xl);
  overflow: hidden;
  background: var(--surface-2);
}
.weekday {
  padding: 10px 10px 8px;
  background: var(--surface);
  border-bottom: 1px solid var(--line);
  font: 600 12px/16px var(--font-sans);
  color: var(--text-3);
}
.day {
  min-height: 150px;
  padding: var(--space-2);
  background: var(--surface);
  min-width: 0;
}
.month-grid .day {
  min-height: 120px;
}
.day-heading {
  font: 600 18px/24px var(--font-sans);
  margin-bottom: var(--space-1);
}
.day.today {
  background: var(--primary-tint);
}
.day.today .day-heading {
  color: var(--primary-hover);
}
.day.out {
  background: var(--bg);
  color: var(--text-3);
}
.day.over {
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}
.calendar-event {
  --event-color: var(--group-1);
  border-radius: var(--radius-md);
  border: 1px solid var(--primary-200);
  border-color: color-mix(in srgb, var(--event-color) 28%, var(--surface));
  background: var(--group-1-soft);
  background: color-mix(in srgb, var(--event-color) 10%, var(--surface));
  color: var(--text);
  padding: 6px 8px;
  margin-bottom: var(--space-1);
  overflow-wrap: anywhere;
}
.calendar-event > .small:first-child {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--text-2);
  font-size: 12px;
}
.calendar-event > .small:first-child::before {
  content: "";
  flex: none;
  width: 8px;
  height: 8px;
  border-radius: 2px;
  background: var(--event-color);
}
.calendar-event > .small:first-child strong {
  color: var(--text);
}
.calendar-event.draggable {
  cursor: grab;
}
.list-event {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  gap: var(--space-2);
}
.calendar-event a,
.edit-single {
  font-weight: 600;
  color: var(--text);
  text-decoration: none;
}
.calendar-event a:hover,
.edit-single:hover {
  text-decoration: underline;
}
.edit-single {
  border: 0;
  background: none;
  padding: 0;
  text-align: left;
  cursor: pointer;
}
.mobile-day {
  display: none;
}
@media (max-width: 820px) {
  .calendar-grid {
    grid-template-columns: 1fr;
  }
  .weekday {
    display: none;
  }
  .mobile-day {
    display: inline;
    margin-inline-end: var(--space-1);
  }
  .day,
  .month-grid .day {
    min-height: auto;
  }
  .calendar-event {
    padding: var(--space-2);
  }
}
</style>

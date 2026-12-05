<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { agendaPermissions, type dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { berlinDay, berlinTime, dateTime } from "../date";
import Feedback from "../components/Feedback.vue";
import EventDataPanel from "../components/EventDataPanel.vue";
import PageHeading from "../components/PageHeading.vue";
import PositionCard from "../components/PositionCard.vue";
import RequestDialog from "../components/RequestDialog.vue";
import ScheduleForm from "../components/ScheduleForm.vue";
import EventChangePreview from "../components/EventChangePreview.vue";
import { useSession } from "../session";
import { useTask } from "../task";

const id = String(useRoute().params.id);
const router = useRouter();
const session = useSession();
const params = { path: { id } };
const event = ref<z.infer<typeof dto.eventDetail>>();
const catalog = ref<z.infer<typeof dto.service>[]>([]);
const serviceId = ref("");
const count = ref(1);
const editing = ref(false);
const change = ref<{
  schedule: z.infer<typeof dto.scheduleInput>;
  scope?: z.infer<typeof dto.seriesScope>;
  rule?: z.infer<typeof dto.recurrenceInput>;
}>();
const bookings = ref<z.infer<typeof dto.bookingView>[]>([]);
const swaps = ref<z.infer<typeof dto.swapView>[]>([]);
const ask = ref<z.infer<typeof dto.position>>();
const asking = computed({
  get: () => !!ask.value,
  set: (open: boolean) => {
    if (!open) ask.value = undefined;
  },
});
const { run, error, busy, notice } = useTask();
const writable = computed(() => !session.actor?.simulation);
const canReadCalendar = computed(
  () =>
    event.value &&
    session.can("calendar.read", {
      campusId: event.value.eventGroup.campusId,
      eventGroupId: event.value.eventGroupId,
    }),
);
const canOpenAgenda = computed(() => {
  const group = event.value?.eventGroup;
  return (
    group &&
    (session.can("settings.manage") ||
      agendaPermissions.some((right) =>
        session.can(right, {
          eventGroupId: group.id,
          campusId: group.campusId,
        }),
      ))
  );
});
const groups = computed(() => {
  type Position = z.infer<typeof dto.position>;
  const result = new Map<
    string,
    { service: Position["service"]; positions: Position[] }
  >();
  for (const position of event.value?.positions ?? []) {
    const { service } = position;
    const group = result.get(service.id);
    if (group) group.positions.push(position);
    else result.set(service.id, { service, positions: [position] });
  }
  return [...result.values()];
});
const accepted = computed(
  () =>
    event.value?.positions.filter((position) => position.state === "ACCEPTED")
      .length ?? 0,
);

async function load() {
  event.value = await result(api.GET("/api/events/{id}", { params }));
  const { startsAt, endsAt } = event.value.appointment;
  const canReadResources = session.can("resource.read", {
    campusId: event.value.eventGroup.campusId,
  });
  [bookings.value, swaps.value] = await Promise.all([
    canReadResources
      ? result(
          api.GET("/api/resources/bookings", {
            params: { query: { eventId: id, startsAt, endsAt } },
          }),
        )
      : [],
    event.value.canAssign
      ? result(api.GET("/api/events/{id}/swaps", { params }))
      : [],
  ]);
  if (writable.value && event.value.canAssign)
    catalog.value = await result(
      api.GET("/api/services", { params: { query: { eventId: id } } }),
    );
}
void run(load);

function changeService() {
  count.value =
    event.value?.positions.filter(
      (position) => position.service.id === serviceId.value,
    ).length || 1;
}
function demand() {
  return run(async () => {
    await result(
      api.PATCH("/api/events/{id}/demand", {
        params,
        body: { serviceId: serviceId.value, count: count.value },
      }),
    );
    await load();
  }, "common.saved");
}
function save(
  schedule: z.infer<typeof dto.scheduleInput>,
  _groupId?: string,
  options?: {
    scope?: z.infer<typeof dto.seriesScope>;
    rule?: z.infer<typeof dto.recurrenceInput>;
  },
) {
  const current = event.value?.appointment;
  if (!current) return;
  change.value = { schedule, scope: options?.scope, rule: options?.rule };
  if (
    !options?.scope &&
    current.venueId === schedule.venueId &&
    +new Date(current.startsAt) === +new Date(schedule.startsAt) &&
    +new Date(current.endsAt) === +new Date(schedule.endsAt)
  )
    void confirmChange(false);
}
function confirmChange(reconfirm: boolean) {
  return run(async () => {
    const pending = change.value;
    const current = event.value?.appointment;
    if (!pending || !current) return;
    if (current.seriesId && pending.scope)
      await result(
        api.PATCH("/api/calendar/series/occurrences/{id}", {
          params,
          body: {
            schedule: pending.schedule,
            scope: pending.scope,
            rule: pending.rule,
            expectedRevision: current.revision,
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
            expectedRevision: current.revision,
            reconfirm,
          },
        }),
      );
    change.value = undefined;
    editing.value = false;
    try {
      await load();
    } catch (error) {
      if (current.seriesId) await router.push("/kalender");
      else throw error;
    }
  }, "common.saved");
}
function approveSwap(id: string, approve: boolean) {
  return run(async () => {
    await result(
      api.POST("/api/service-swaps/{id}/approve", {
        params: { path: { id } },
        body: { approve },
      }),
    );
    await load();
  }, "common.saved");
}
function archive() {
  if (
    !window.confirm(
      "Dieses Event archivieren und aktive Einteilungen aufheben?",
    )
  )
    return;
  return run(async () => {
    await result(api.PATCH("/api/events/{id}/archive", { params }));
    await router.push("/kalender");
  });
}
function requested() {
  ask.value = undefined;
  return run(load, "service.requestSent");
}
function withdraw(positionId: string) {
  if (busy.value || !window.confirm("Diese Einteilung zurückziehen?")) return;
  return run(async () => {
    await result(
      api.POST("/api/positions/{id}/withdraw", {
        params: { path: { id: positionId } },
      }),
    );
    await load();
  }, "common.saved");
}
</script>

<template>
  <PageHeading :title="event?.appointment.title ?? $t('calendar.event')" detail>
    <template #breadcrumb>
      <RouterLink v-if="event" :to="'/eventgruppen/' + event.eventGroupId">
        {{ event.eventGroup.name }}
      </RouterLink>
      <RouterLink v-else to="/kalender">{{ $t("nav.calendar") }}</RouterLink>
    </template>
    <q-btn
      v-if="canOpenAgenda"
      :to="'/events/' + id + '/ablaufplan'"
      outline
      color="primary"
      no-caps
      label="Ablaufplan öffnen"
    />
    <a
      v-if="canReadCalendar && !session.actor?.simulation"
      :href="'/api/events/' + id + '/calendar.ics'"
      class="gp-btn gp-btn--outline"
      >{{ $t("feeds.download") }}</a
    >
    <q-btn
      v-if="
        writable &&
        event &&
        (event.appointment.seriesId ? event.canSeriesEdit : event.canEdit)
      "
      color="primary"
      outline
      no-caps
      :label="$t('common.edit')"
      @click="editing = true"
    />
  </PageHeading>
  <div class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <template v-if="event">
      <div class="panel">
        <div class="grid">
          <div>
            <h3>{{ $t("calendar.begins") }}</h3>
            <p>
              {{ dateTime(event.appointment.startsAt) }} –
              {{ berlinTime(event.appointment.endsAt) }}
            </p>
          </div>
          <div>
            <h3>{{ $t("calendar.venue") }}</h3>
            <p>{{ event.appointment.venue.name }}</p>
            <div class="muted">
              {{
                [event.appointment.venue.room, event.appointment.venue.address]
                  .filter(Boolean)
                  .join(" · ")
              }}
            </div>
          </div>
        </div>
      </div>
      <section v-if="bookings.length" class="panel stack">
        <h2>{{ $t("resources.bookings") }}</h2>
        <div v-for="booking in bookings" :key="booking.id" class="toolbar">
          <span>{{ booking.resourceName }}</span><span
            class="pill"
            :class="booking.status === 'CONFIRMED' ? 'ACCEPTED' : 'REQUESTED'"
            >{{ $t("resources." + booking.status) }}</span
          >
        </div>
      </section>
      <section v-if="swaps.length" class="panel stack">
        <h2>{{ $t("swap.pending") }}</h2>
        <div v-for="swap in swaps" :key="swap.id" class="toolbar">
          <span>{{ swap.serviceName }} · {{ $t("swap." + swap.status) }}</span>
          <div v-if="writable" class="actions">
            <q-btn
              color="primary"
              no-caps
              :label="$t('swap.approve')"
              @click="approveSwap(swap.id, true)"
            /><q-btn
              outline
              color="primary"
              no-caps
              :label="$t('swap.decline')"
              @click="approveSwap(swap.id, false)"
            />
          </div>
        </div>
      </section>
      <EventDataPanel v-if="event.canReadData" :event-id="id" />
      <section
        v-if="writable && event.canAssign && catalog.length"
        class="panel stack"
      >
        <h2>{{ $t("service.demand") }}</h2>
        <form class="stack" @submit.prevent="demand">
          <div class="fields">
            <label class="field"
              >{{ $t("service.service") }}
              <select v-model="serviceId" required @change="changeService">
                <option value="">{{ $t("common.choose") }}</option>
                <option
                  v-for="service in catalog"
                  :key="service.id"
                  :value="service.id"
                >
                  {{ service.name }}
                </option>
              </select>
            </label>
            <label class="field"
              >{{ $t("service.count") }}
              <input
                v-model.number="count"
                type="number"
                min="0"
                max="50"
                required
            /></label>
          </div>
          <div>
            <q-btn
              type="submit"
              color="primary"
              no-caps
              :label="$t('common.save')"
              :disable="busy"
            />
          </div>
        </form>
      </section>
      <section v-if="event.canReadServices" class="panel stack">
        <div class="toolbar">
          <h2>{{ $t("service.title") }}</h2>
          <span v-if="event.positions.length" class="pill">{{
            $t(
              accepted === event.positions.length
                ? "service.fulfilled"
                : "service.acceptedCount",
              { accepted, total: event.positions.length },
            )
          }}</span>
        </div>
        <p v-if="!groups.length" class="muted">{{ $t("service.noDemand") }}</p>
        <section
          v-for="{ service, positions } in groups"
          :key="service.id"
          class="stack"
        >
          <h3>{{ service.name }}</h3>
          <div class="grid">
            <PositionCard
              v-for="position in positions"
              :key="position.id"
              :position="position"
              history
              :writable="writable && event.canAssign"
              @request="ask = position"
              @withdraw="withdraw(position.id)"
            />
          </div>
        </section>
      </section>
      <p v-else class="muted">{{ $t("service.noAccess") }}</p>
    </template>
  </div>
  <q-dialog v-model="editing" @hide="change = undefined">
    <q-card v-if="event" class="dialog-panel stack">
      <Feedback :error="error" :busy="busy" />
      <ScheduleForm
        v-show="!change"
        :saving="busy"
        :item="event.appointment"
        :group-id="event.eventGroupId"
        :day="berlinDay(event.appointment.startsAt)"
        :heading="$t('common.edit')"
        @save="save"
        @cancel="editing = false"
      />
      <EventChangePreview
        v-if="change"
        :event-id="id"
        :schedule="change.schedule"
        :scope="change.scope"
        :rule="change.rule"
        :saving="busy"
        @confirm="confirmChange"
        @cancel="change = undefined"
      />
      <q-btn
        v-if="event.canEdit && !change"
        flat
        no-caps
        color="negative"
        :label="$t('common.archive')"
        @click="archive"
      />
    </q-card>
  </q-dialog>
  <q-dialog v-model="asking"
    ><RequestDialog
      v-if="ask"
      :id="ask.id"
      :replacement="!!ask.attempts.length"
      @saved="requested"
      @cancel="ask = undefined"
  /></q-dialog>
</template>

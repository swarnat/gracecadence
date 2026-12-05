<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { eventGroupColors, type dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";
import CalendarFeeds from "../components/CalendarFeeds.vue";
import EventTemplatePanel from "../components/EventTemplatePanel.vue";
import { addDays, berlinDay, dateTime, berlinMidnight } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";

const route = useRoute();
const session = useSession();
const id = computed(() => String(route.params.id));
const group = ref<z.infer<typeof dto.eventGroup>>();
const events = ref<z.infer<typeof dto.eventItem>[]>([]);
const campus = ref("");
const { run, error, busy } = useTask();
const planningTarget = computed(() => ({
  eventGroupId: group.value?.id,
  campusId: group.value?.campusId,
}));
const canSeePlan = computed(
  () =>
    session.can("service.read", planningTarget.value) ||
    session.can("service.assign", planningTarget.value),
);
const canSeeCalendar = computed(() =>
  (
    [
      "calendar.read",
      "event.read",
      "event.edit",
      "event.data.read",
      "event.data.edit",
    ] as const
  ).some((permission) => session.can(permission, planningTarget.value)),
);

watch(
  id,
  (groupId, _previous, onCleanup) => {
    let active = true;
    onCleanup(() => {
      active = false;
    });
    group.value = undefined;
    events.value = [];
    campus.value = "";
    void run(async () => {
      const groups = await result(api.GET("/api/event-groups"));
      const selected = groups.find((item) => item.id === groupId);
      if (!selected) throw new Error("Diese Eventgruppe ist nicht verfügbar.");
      const today = berlinDay();
      const from = berlinMidnight(today);
      const to = berlinMidnight(addDays(today, 28));
      const [directory, upcoming] = await Promise.all([
        result(api.GET("/api/directory")),
        result(
          api.GET("/api/events", {
            params: { query: { from, to, eventGroupId: groupId } },
          }),
        ),
      ]);
      if (!active) return;
      group.value = selected;
      campus.value =
        directory.campuses.find((item) => item.id === selected.campusId)
          ?.name ?? "";
      events.value = upcoming;
    });
  },
  { immediate: true },
);
</script>

<template>
  <Feedback :error="error" :busy="busy" />
  <template v-if="group">
    <PageHeading :title="group.name" :summary="campus" detail>
      <template #breadcrumb>
        <RouterLink to="/eventgruppen">{{ $t("nav.eventGroups") }}</RouterLink>
      </template>
      <RouterLink
        v-if="canSeeCalendar"
        :to="{ path: '/kalender', query: { eventGroupId: group.id } }"
      >
        Im Kalender ansehen
      </RouterLink>
      <RouterLink
        v-if="canSeePlan"
        :to="{ path: '/dienstplan', query: { eventGroupId: group.id } }"
      >
        Dienstplan ansehen
      </RouterLink>
      <span :style="{ color: eventGroupColors[group.color] }" aria-hidden="true"
        >●</span
      >
    </PageHeading>
    <p v-if="group.description" class="panel description">
      {{ group.description }}
    </p>
    <section class="panel stack">
      <h2>Termine der nächsten vier Wochen</h2>
      <p v-if="!events.length" class="muted">
        Für dich sind in diesem Zeitraum keine Termine sichtbar.
      </p>
      <ul v-else>
        <li v-for="event in events" :key="event.id">
          <RouterLink v-if="event.canOpen" :to="'/events/' + event.id">{{
            event.appointment.title
          }}</RouterLink>
          <strong v-else>{{ event.appointment.title }}</strong>
          <span>
            · {{ dateTime(event.appointment.startsAt) }} ·
            {{ event.appointment.venue.name }}</span
          >
        </li>
      </ul>
    </section>
    <EventTemplatePanel
      v-if="session.can('eventGroup.manage', planningTarget)"
      :key="group.id"
      :group-id="group.id"
      :writable="!session.actor?.simulation"
    />
    <CalendarFeeds
      v-if="
        !session.actor?.simulation &&
        session.can('calendar.read', planningTarget)
      "
      :key="group.id"
      :group-id="group.id"
    />
  </template>
</template>

<style scoped>
.description {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

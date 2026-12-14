<script setup lang="ts">
import { eventGroupColors } from "../event-group-colors";
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";
import CalendarFeeds from "../components/CalendarFeeds.vue";
import EventTemplatePanel from "../components/EventTemplatePanel.vue";
import { addDays, berlinDay, dateTime, berlinMidnight } from "../date";
import { calendarPermissions } from "@gemeinde/contracts/access";
import { useSession } from "../session";
import { useLatest } from "../latest";
import { useTask } from "../task";
import type { EventGroup, EventItem } from "../types";

const route = useRoute();
const { t } = useI18n();
const session = useSession();
const id = computed(() => String(route.params.id));
const group = ref<EventGroup>();
const events = ref<EventItem[]>([]);
const campus = ref("");
const { run, error, busy } = useTask();
const planningTarget = computed(() => ({
  eventGroupId: group.value?.id,
  campusId: group.value?.campusId,
}));
const canSeePlan = computed(() =>
  session.canAny(["service.read", "service.assign"], planningTarget.value),
);
const canSeeCalendar = computed(() =>
  session.canAny(calendarPermissions, planningTarget.value),
);

const upcomingDays = 28;
const latest = useLatest(async (signal, groupId: string) => {
  const groups = await result(api.GET("/api/event-groups", { signal }));
  const selected = groups.find((item) => item.id === groupId);
  if (!selected) throw new Error(t("admin.eventGroupPage.unavailable"));
  const today = berlinDay();
  const from = berlinMidnight(today);
  const to = berlinMidnight(addDays(today, upcomingDays));
  const [directory, upcoming] = await Promise.all([
    result(api.GET("/api/directory", { signal })),
    result(
      api.GET("/api/events", {
        params: { query: { from, to, eventGroupId: groupId } },
        signal,
      }),
    ),
  ]);
  return { selected, directory, upcoming };
});

watch(
  id,
  (groupId) => {
    group.value = undefined;
    events.value = [];
    campus.value = "";
    void run(async () => {
      const loaded = await latest.run(groupId);
      if (!loaded) return;
      const { selected, directory, upcoming } = loaded;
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
        {{ $t("admin.eventGroupPage.calendar") }}
      </RouterLink>
      <RouterLink
        v-if="canSeePlan"
        :to="{ path: '/dienstplan', query: { eventGroupId: group.id } }"
      >
        {{ $t("admin.eventGroupPage.plan") }}
      </RouterLink>
      <span
        class="group-dot"
        :style="{ color: eventGroupColors[group.color] }"
        aria-hidden="true"
      ></span>
    </PageHeading>
    <p v-if="group.description" class="panel description">
      {{ group.description }}
    </p>
    <section class="panel stack">
      <h2>{{ $t("admin.eventGroupPage.upcoming") }}</h2>
      <p v-if="!events.length" class="muted">
        {{ $t("admin.eventGroupPage.noEvents") }}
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
      :writable="!session.readOnly"
    />
    <CalendarFeeds
      v-if="!session.readOnly && session.can('calendar.read', planningTarget)"
      :key="group.id"
      :group-id="group.id"
    />
  </template>
</template>

<style scoped>
.group-dot::before {
  content: "●";
}
.description {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

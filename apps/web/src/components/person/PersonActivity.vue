<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result } from "../../api";
import { dateTime } from "../../date";
import type { PersonActivity } from "../../types";

const props = defineProps<{
  personId: string;
  /** Changes after the person was saved; reloads shown data. */
  revision: number;
  run: (callback: () => Promise<void>) => Promise<void>;
}>();
const activity = ref<PersonActivity>();
async function show() {
  activity.value = await result(
    api.GET("/api/people/{id}/activity", {
      params: { path: { id: props.personId } },
    }),
  );
}
watch(
  () => props.revision,
  () => {
    if (activity.value) void props.run(show);
  },
);
</script>

<template>
  <section class="panel stack">
    <div class="toolbar">
      <h2>{{ $t("person.activity") }}</h2>
      <q-btn
        flat
        no-caps
        :label="$t('person.showActivity')"
        @click="run(show)"
      />
    </div>
    <template v-if="activity">
      <div v-if="activity.memberships.length">
        <h3>{{ $t("person.memberships") }}</h3>
        <ul>
          <li v-for="membership in activity.memberships" :key="membership.id">
            {{ membership.groupName }} · {{ membership.roleName }} ·
            {{ $t("state." + membership.state) }}
            <span class="muted">
              · {{ $t("group.validFrom") }} {{ membership.validFrom }}
              <template v-if="membership.validTo">
                – {{ membership.validTo }}</template
              >
            </span>
          </li>
        </ul>
      </div>
      <div v-if="activity.assignments.length">
        <h3>{{ $t("person.assignments") }}</h3>
        <ul>
          <li v-for="assignment in activity.assignments" :key="assignment.id">
            <RouterLink
              v-if="assignment.eventId"
              :to="'/events/' + assignment.eventId"
            >
              {{ assignment.title }}
            </RouterLink>
            <span v-else>{{ assignment.title }}</span>
            · {{ dateTime(assignment.startsAt) }} ·
            {{ assignment.serviceName }} ·
            {{ $t("service.position", { number: assignment.number }) }} ·
            {{ $t("state." + assignment.state) }}
          </li>
        </ul>
      </div>
      <p
        v-if="!activity.memberships.length && !activity.assignments.length"
        class="muted"
      >
        {{ $t("common.empty") }}
      </p>
    </template>
  </section>
</template>

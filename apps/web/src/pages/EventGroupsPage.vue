<script setup lang="ts">
import { eventGroupColors } from "../event-group-colors";
import { computed, ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import { useTask } from "../task";
import type { EventGroup, NamedRecord } from "../types";

const groups = ref<EventGroup[]>([]);
const campuses = ref<NamedRecord[]>([]);
const search = ref("");
const { run, busy, error } = useTask();
const matches = computed(() => {
  const query = search.value.trim().toLocaleLowerCase("de");
  return groups.value
    .map((group) => ({
      ...group,
      campus:
        campuses.value.find((campus) => campus.id === group.campusId)?.name ??
        "",
    }))
    .filter(
      ({ name, campus }) =>
        name.toLocaleLowerCase("de").includes(query) ||
        campus.toLocaleLowerCase("de").includes(query),
    );
});

void run(async () => {
  const [visible, directory] = await Promise.all([
    result(api.GET("/api/event-groups")),
    result(api.GET("/api/directory")),
  ]);
  groups.value = visible;
  campuses.value = directory.campuses;
});
</script>

<template>
  <PageHeading :title="$t('nav.eventGroups')" />
  <Feedback :busy="busy" :error="error" />
  <label v-if="groups.length" class="field">
    {{ $t("admin.eventGroupList.search") }}
    <input v-model="search" type="search" />
  </label>
  <p v-if="!busy && !error && !matches.length" class="panel">
    {{
      $t(
        search.trim()
          ? "admin.eventGroupList.noMatch"
          : "admin.eventGroupList.noneVisible",
      )
    }}
  </p>
  <ul v-if="matches.length" class="grid group-list">
    <li v-for="group in matches" :key="group.id" class="panel stack">
      <h2>
        <span
          class="group-dot"
          :style="{ color: eventGroupColors[group.color] }"
          aria-hidden="true"
        ></span>
        <RouterLink :to="'/eventgruppen/' + group.id">{{
          group.name
        }}</RouterLink>
      </h2>
      <p v-if="group.campus" class="muted">{{ group.campus }}</p>
    </li>
  </ul>
</template>

<style scoped>
.group-list {
  list-style: none;
  padding: 0;
}
.group-dot::before {
  content: "●";
}
.group-list h2,
.group-list p {
  margin: 0;
}
</style>

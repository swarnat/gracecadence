<script setup lang="ts">
import { computed, ref } from "vue";
import { eventGroupColors, type dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import { useTask } from "../task";

const groups = ref<z.infer<typeof dto.eventGroup>[]>([]);
const campuses = ref<z.infer<typeof dto.named>[]>([]);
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
    Eventgruppe oder Standort suchen
    <input v-model="search" type="search" />
  </label>
  <p v-if="!busy && !error && !matches.length" class="panel">
    {{
      search.trim()
        ? "Keine passenden Eventgruppen gefunden."
        : "Für dich sind keine Eventgruppen sichtbar."
    }}
  </p>
  <ul v-if="matches.length" class="grid group-list">
    <li v-for="group in matches" :key="group.id" class="panel stack">
      <h2>
        <span
          :style="{ color: eventGroupColors[group.color] }"
          aria-hidden="true"
          >●</span
        >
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
.group-list h2,
.group-list p {
  margin: 0;
}
</style>

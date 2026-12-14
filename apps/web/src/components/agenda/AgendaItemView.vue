<script setup lang="ts">
import type { AgendaItem } from "../../types";
import { useSession } from "../../session";
import { useAgenda } from "./agenda-plan";

defineProps<{
  eventId: string;
  item: AgendaItem;
  time?: string;
  busy: boolean;
}>();
const emit = defineEmits<{
  download: [arrangementId: string];
  lyrics: [songId: string];
}>();
const session = useSession();
const {
  servicesById,
  arrangementById,
  songTitles,
  teamName,
  assignee,
  songInfo,
} = useAgenda();
</script>

<template>
  <li class="panel stack">
    <div class="toolbar">
      <h2>{{ time }} · {{ item.title }}</h2>
      <span class="muted">{{
        $t("agenda.minutes", { minutes: item.duration })
      }}</span>
    </div>
    <p v-if="teamName(item)">
      <strong>{{ $t("agenda.responsibleTeam") }}</strong> ·
      {{ teamName(item) }}
      <span v-if="item.serviceId">
        · {{ servicesById.get(item.serviceId)?.name }}</span
      >
    </p>
    <p v-if="item.notes" class="agenda-notes">{{ item.notes }}</p>
    <ul v-if="item.tasks.length">
      <li v-for="(task, taskIndex) in item.tasks" :key="taskIndex">
        {{ task.title }} · {{ assignee(task.personId, item) }}
      </li>
    </ul>
    <div v-if="item.song" class="actions">
      <strong>{{ songTitles[item.song.id] }}</strong>
      <span>{{ songInfo(item.song) }}</span>
      <span
        v-if="item.song.arrangement && !item.song.arrangementId"
        class="small muted"
        >{{ $t("arrangements.legacy") }}</span
      >
      <a
        v-if="
          !session.readOnly &&
          item.song.arrangementId &&
          arrangementById.get(item.song.arrangementId)?.hasScore
        "
        :href="`/api/events/${eventId}/agenda/arrangements/${item.song.arrangementId}/score`"
        >{{ $t("arrangements.download") }}</a
      >
      <q-btn
        v-if="
          item.song.arrangementId &&
          arrangementById.has(item.song.arrangementId)
        "
        flat
        no-caps
        color="primary"
        :label="$t('arrangements.downloadSongBeamer')"
        :disable="busy"
        @click="emit('download', item.song.arrangementId)"
      />
      <q-btn
        flat
        no-caps
        :label="$t('agenda.showLyrics')"
        @click="emit('lyrics', item.song.id)"
      />
    </div>
  </li>
</template>

<style scoped>
ul {
  margin: 0;
}
.agenda-notes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { AgendaResult, SongSummary } from "../../types";
import Feedback from "../Feedback.vue";

const props = defineProps<{ eventId: string }>();
const open = defineModel<boolean>({ required: true });
const emit = defineEmits<{
  select: [song: SongSummary, arrangements: AgendaResult["arrangements"]];
}>();
const search = ref("");
const matches = ref<SongSummary[]>([]);
const { run, busy, error } = useTask();

function find() {
  return run(async () => {
    const page = await result(
      api.GET("/api/events/{id}/agenda/songs", {
        params: { path: { id: props.eventId }, query: { q: search.value } },
      }),
    );
    matches.value = page.items;
  });
}

watch(open, (opened) => {
  if (!opened) return;
  search.value = "";
  matches.value = [];
  void find();
});

function select(song: SongSummary) {
  return run(async () => {
    const active = await result(
      api.GET("/api/events/{id}/agenda/songs/{songId}/arrangements", {
        params: { path: { id: props.eventId, songId: song.id } },
      }),
    );
    emit("select", song, active);
  });
}
</script>

<template>
  <q-dialog v-model="open">
    <q-card class="dialog-panel stack">
      <h2>{{ $t("agenda.chooseSong") }}</h2>
      <form class="stack" @submit.prevent="find">
        <label class="field"
          >{{ $t("agenda.songSearch") }}
          <input v-model="search" type="search" maxlength="150"
        /></label>
        <div class="actions">
          <q-btn
            type="submit"
            color="primary"
            no-caps
            :label="$t('common.search')"
            :disable="busy"
          />
        </div>
      </form>
      <Feedback :error="error" :busy="busy" />
      <p v-if="!busy && !matches.length" class="muted">
        {{ $t("agenda.noSongs") }}
      </p>
      <ul v-else class="stack">
        <li v-for="song in matches" :key="song.id">
          <q-btn flat no-caps :label="song.title" @click="select(song)" />
        </li>
      </ul>
      <q-btn flat no-caps :label="$t('common.close')" @click="open = false" />
    </q-card>
  </q-dialog>
</template>

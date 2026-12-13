<script setup lang="ts">
import {
  songReadPermissions,
  songWritePermissions,
} from "@gemeinde/contracts/songs";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result, saveDownload } from "../api";
import Feedback from "../components/Feedback.vue";
import SongArrangements from "../components/SongArrangements.vue";
import SongDetails from "../components/SongDetails.vue";
import SongLyrics from "../components/SongLyrics.vue";
import TagList from "../components/TagList.vue";
import PageHeading from "../components/PageHeading.vue";
import { chosenFiles } from "../dom";
import { useSession } from "../session";
import { useTask } from "../task";
import type { SongDetail, SongListItem, SongTag } from "../types";
const session = useSession();
const { t } = useI18n();
const canRead = computed(() => session.canAny(songReadPermissions));
/** Import and song details share the song write rights. */
const canEdit = computed(
  () => !session.readOnly && session.canAny(songWritePermissions),
);
const { run, error, busy, notice } = useTask();
const { run: runDetail, error: detailError, busy: detailBusy } = useTask();
const songs = ref<SongListItem[]>([]);
const selectedSong = ref<SongDetail>();
const search = ref("");
const query = ref("");
const tags = ref<SongTag[]>([]);
const tag = ref("");
const page = ref(1);
const hasMore = ref(false);
const failures = ref<string[]>([]);
const selectedFiles = ref<File[]>([]);
const fileInput = ref<HTMLInputElement>();

async function load(nextPage: number, q = query.value) {
  const response = await result(
    api.GET("/api/songs", {
      params: { query: { q, tag: tag.value || undefined, page: nextPage } },
    }),
  );
  songs.value = response.items;
  hasMore.value = response.hasMore;
  query.value = q;
  page.value = nextPage;
}

async function loadTags() {
  tags.value = await result(api.GET("/api/songs/tags"));
  if (tag.value && !tags.value.some(({ id }) => id === tag.value))
    tag.value = "";
}

function detailsSaved(song: SongDetail) {
  selectedSong.value = song;
  const listed = songs.value.find(({ id }) => id === song.id);
  if (listed) listed.tags = song.tags;
  void run(loadTags);
}

function selectFiles(event: Event) {
  selectedFiles.value = chosenFiles(event);
}

function upload() {
  return run(async () => {
    failures.value = [];
    for (const file of selectedFiles.value) {
      const body = new FormData();
      body.set("file", file);
      try {
        await result(
          api.POST("/api/songs", {
            body: { file: file.name },
            bodySerializer: () => body,
          }),
        );
      } catch (cause) {
        failures.value.push(
          file.name +
            " · " +
            (cause instanceof Error ? cause.message : t("songs.importFailed")),
        );
      }
    }
    selectedFiles.value = [];
    if (fileInput.value) fileInput.value.value = "";
    search.value = "";
    await load(1, "");
  });
}

function preview(song: SongListItem) {
  selectedSong.value = undefined;
  return runDetail(async () => {
    selectedSong.value = await result(
      api.GET("/api/songs/{id}", { params: { path: { id: song.id } } }),
    );
  });
}

function download(song: SongListItem) {
  return run(async () => {
    const file = await result(
      api.GET("/api/songs/{id}/file", {
        params: { path: { id: song.id } },
        parseAs: "blob",
      }),
    );
    saveDownload(file, song.fileName);
  });
}

if (canRead.value) void run(() => Promise.all([load(1), loadTags()]).then());
</script>

<template>
  <PageHeading :title="$t('songs.title')" />
  <p v-if="!canRead" class="panel">
    {{ $t("songs.forbidden") }}
  </p>
  <div v-else class="stack">
    <form v-if="canEdit" class="panel stack" @submit.prevent="upload">
      <label class="field">
        {{ $t("songs.files") }}
        <input
          ref="fileInput"
          type="file"
          accept=".sng"
          multiple
          :disabled="busy"
          @change="selectFiles"
        />
      </label>
      <div>
        <q-btn
          type="submit"
          color="primary"
          no-caps
          :label="$t('songs.import')"
          :disable="busy || !selectedFiles.length"
        />
      </div>
      <ul v-if="failures.length" class="error" role="alert">
        <li v-for="(message, index) in failures" :key="index">{{ message }}</li>
      </ul>
    </form>
    <div class="panel stack">
      <form class="actions" @submit.prevent="run(() => load(1, search.trim()))">
        <label class="field">
          {{ $t("songs.search") }}
          <input v-model="search" type="search" maxlength="150" />
        </label>
        <label v-if="tags.length" class="field">
          {{ $t("songs.tag") }}
          <select v-model="tag" @change="run(() => load(1, search.trim()))">
            <option value="">{{ $t("songs.allTags") }}</option>
            <option v-for="option in tags" :key="option.id" :value="option.id">
              {{ option.name }}
            </option>
          </select>
        </label>
        <q-btn
          type="submit"
          color="primary"
          no-caps
          :label="$t('common.search')"
          :disable="busy"
        />
      </form>
      <Feedback :error="error" :busy="busy" :notice="notice" />
      <p v-if="!songs.length && !busy" class="muted">
        {{ $t("songs.none") }}
      </p>
      <ul v-else class="song-list stack">
        <li v-for="song in songs" :key="song.id" class="toolbar">
          <div>
            <strong>{{ song.title }}</strong>
            <div v-if="song.author || song.melody" class="muted">
              {{ [song.author, song.melody].filter(Boolean).join(" · ") }}
            </div>
            <div class="small muted">{{ song.fileName }}</div>
            <TagList
              class="song-tags"
              :tags="song.tags"
              :label="$t('songs.tagsOf', { title: song.title })"
            />
          </div>
          <div class="actions">
            <q-btn
              flat
              no-caps
              color="primary"
              :label="$t('songs.showLyrics')"
              :disable="detailBusy"
              @click="preview(song)"
            />
            <q-btn
              outline
              no-caps
              color="primary"
              :label="$t('songs.download')"
              :disable="busy"
              @click="download(song)"
            />
          </div>
        </li>
      </ul>
      <div v-if="page > 1 || hasMore" class="actions">
        <q-btn
          flat
          no-caps
          :label="$t('songs.previous')"
          :disable="busy || page === 1"
          @click="run(() => load(page - 1))"
        />
        <span>{{ $t("songs.page", { page }) }}</span>
        <q-btn
          flat
          no-caps
          :label="$t('songs.next')"
          :disable="busy || !hasMore"
          @click="run(() => load(page + 1))"
        />
      </div>
    </div>
    <Feedback v-if="detailError" :error="detailError" />
    <q-dialog
      :model-value="!!selectedSong"
      aria-labelledby="song-lyrics-title"
      @update:model-value="selectedSong = undefined"
    >
      <q-card v-if="selectedSong" class="dialog-panel song-lyrics-dialog">
        <h2 id="song-lyrics-title">{{ selectedSong.title }}</h2>
        <SongDetails
          :key="selectedSong.id"
          class="song-lyrics-dialog__details"
          :song="selectedSong"
          :known-tags="tags"
          :can-edit="canEdit"
          @saved="detailsSaved"
        />
        <div class="song-lyrics-dialog__body">
          <SongLyrics
            class="song-lyrics-dialog__pane"
            :sections="selectedSong.sections"
            tabindex="0"
          />
          <SongArrangements
            :key="selectedSong.id"
            class="song-lyrics-dialog__pane"
            :song="selectedSong"
            :writable="!session.readOnly && session.can('song.edit')"
            :simulated="session.readOnly"
            tabindex="0"
          />
        </div>
        <q-btn
          flat
          no-caps
          :label="$t('common.close')"
          @click="selectedSong = undefined"
        />
      </q-card>
    </q-dialog>
  </div>
</template>

<style scoped>
.song-list {
  list-style: none;
  padding: 0;
  margin: 0;
}
.song-list > li {
  border-bottom: 1px solid var(--line);
  padding: var(--space-2) 0;
  overflow-wrap: anywhere;
}
.song-tags {
  margin-top: var(--space-1);
}
</style>

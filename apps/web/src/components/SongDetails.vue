<script setup lang="ts">
import { computed, ref } from "vue";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";

type SongDetail = z.infer<typeof dto.songDetail>;
type Draft = Omit<
  z.infer<typeof dto.songDetailsInput>,
  "youtubeUrl" | "spotifyUrl" | "songSelectUrl"
> & {
  youtubeUrl: string;
  spotifyUrl: string;
  songSelectUrl: string;
};
const props = defineProps<{ song: SongDetail; writable: boolean }>();
const emit = defineEmits<{ saved: [song: SongDetail] }>();
const { run, busy, error, notice } = useTask();
const draft = ref<Draft>();
const knownTags = ref<string[]>([]);
const tagOptions = ref<string[]>([]);
const typed = ref("");

const links = computed(() =>
  [
    { label: "YouTube", href: props.song.youtubeUrl },
    { label: "Spotify", href: props.song.spotifyUrl },
    { label: "SongSelect", href: props.song.songSelectLink },
  ].filter((link): link is { label: string; href: string } => !!link.href),
);
const tagKey = (name: string) =>
  name.normalize("NFC").trim().replace(/\s+/gu, " ").toLocaleLowerCase("de");

async function loadTags() {
  const tags = await result(api.GET("/api/songs/tags"));
  knownTags.value = tags.map(({ name }) => name);
}

function open() {
  const { youtubeUrl, spotifyUrl, songSelectUrl, tags } = props.song;
  draft.value = {
    youtubeUrl: youtubeUrl ?? "",
    spotifyUrl: spotifyUrl ?? "",
    songSelectUrl: songSelectUrl ?? "",
    tags: tags.map(({ name }) => name),
  };
  void run(loadTags);
}

function filterTags(value: string, update: (callback: () => void) => void) {
  update(() => {
    const needle = tagKey(value);
    tagOptions.value = knownTags.value.filter(
      (name) => !needle || tagKey(name).includes(needle),
    );
  });
}

// Enter adds the typed tag. A known tag keeps its stored spelling.
function createTag(
  value: string,
  done: (item?: string, mode?: "add" | "add-unique" | "toggle") => void,
) {
  const key = tagKey(value);
  if (
    !key ||
    !draft.value ||
    draft.value.tags.some((name) => tagKey(name) === key)
  ) {
    done();
    return;
  }
  const known = knownTags.value.find((name) => tagKey(name) === key);
  done(known ?? value.trim().replace(/\s+/gu, " "), "add-unique");
}

const typedIsNew = computed(() => {
  const key = tagKey(typed.value);
  return (
    !!key &&
    !knownTags.value.some((name) => tagKey(name) === key) &&
    !draft.value?.tags.some((name) => tagKey(name) === key)
  );
});

function save() {
  return run(async () => {
    if (!draft.value) return;
    const { youtubeUrl, spotifyUrl, songSelectUrl, tags } = draft.value;
    const saved = await result(
      api.PUT("/api/songs/{id}/details", {
        params: { path: { id: props.song.id } },
        body: {
          youtubeUrl: youtubeUrl.trim() || null,
          spotifyUrl: spotifyUrl.trim() || null,
          songSelectUrl: songSelectUrl.trim() || null,
          tags,
        },
      }),
    );
    draft.value = undefined;
    emit("saved", saved);
  }, "common.saved");
}
</script>

<template>
  <section class="song-details stack" aria-label="Links und Schlagworte">
    <template v-if="!draft">
      <div class="toolbar">
        <div class="song-details__summary">
          <div v-if="links.length" class="actions" aria-label="Links">
            <q-btn
              v-for="link in links"
              :key="link.label"
              outline
              no-caps
              color="primary"
              type="a"
              :href="link.href"
              target="_blank"
              rel="noopener noreferrer"
              :label="link.label + ' ↗'"
              :aria-label="link.label + ' (öffnet in neuem Tab)'"
            />
          </div>
          <ul
            v-if="song.tags.length"
            class="song-details__tags"
            aria-label="Schlagworte"
          >
            <li v-for="tag in song.tags" :key="tag.id" class="gp-badge">
              # {{ tag.name }}
            </li>
          </ul>
          <p v-if="!links.length && !song.tags.length" class="small muted">
            Keine Links oder Schlagworte hinterlegt.
          </p>
          <p v-if="song.ccli" class="small muted">
            CCLI-Liednummer {{ song.ccli }}
          </p>
        </div>
        <q-btn
          v-if="writable"
          flat
          no-caps
          color="primary"
          label="Links und Schlagworte bearbeiten"
          :disable="busy"
          @click="open"
        />
      </div>
    </template>
    <form v-else class="stack" @submit.prevent="save">
      <div class="fields">
        <label class="field">
          YouTube-Link
          <input
            v-model="draft.youtubeUrl"
            type="url"
            maxlength="500"
            placeholder="https://www.youtube.com/watch?v=…"
          />
        </label>
        <label class="field">
          Spotify-Link
          <input
            v-model="draft.spotifyUrl"
            type="url"
            maxlength="500"
            placeholder="https://open.spotify.com/track/…"
          />
        </label>
        <label class="field">
          SongSelect-Link
          <input
            v-model="draft.songSelectUrl"
            type="url"
            maxlength="500"
            :placeholder="
              song.ccli
                ? `https://songselect.ccli.com/songs/${song.ccli}/`
                : 'https://songselect.ccli.com/songs/…'
            "
          />
          <span v-if="song.ccli" class="hint">
            Leer lassen, um den Link aus der CCLI-Liednummer
            {{ song.ccli }} zu verwenden.
          </span>
        </label>
      </div>
      <q-select
        v-model="draft.tags"
        label="Schlagworte"
        outlined
        dense
        multiple
        use-input
        use-chips
        input-debounce="0"
        new-value-mode="add-unique"
        :options="tagOptions"
        :max-values="30"
        hint="Wähle ein Schlagwort aus oder tippe ein neues ein und drücke Enter."
        @filter="filterTags"
        @new-value="createTag"
        @input-value="typed = $event"
      >
        <template #no-option>
          <q-item v-if="typedIsNew">
            <q-item-section>
              Enter legt „{{ typed.trim() }}“ als neues Schlagwort an.
            </q-item-section>
          </q-item>
        </template>
        <template #after-options>
          <q-item v-if="typedIsNew">
            <q-item-section class="muted">
              Enter legt „{{ typed.trim() }}“ als neues Schlagwort an.
            </q-item-section>
          </q-item>
        </template>
      </q-select>
      <div class="actions">
        <q-btn
          type="submit"
          color="primary"
          no-caps
          label="Speichern"
          :disable="busy"
        />
        <q-btn
          flat
          no-caps
          label="Abbrechen"
          :disable="busy"
          @click="draft = undefined"
        />
      </div>
    </form>
    <Feedback :error="error" :busy="busy" :notice="notice" />
  </section>
</template>

<style scoped>
.song-details__summary {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}
.song-details__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  list-style: none;
  margin: 0;
  padding: 0;
}
</style>

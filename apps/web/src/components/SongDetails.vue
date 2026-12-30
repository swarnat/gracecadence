<script setup lang="ts">
import { songTagKey } from "@gemeinde/contracts/songs";
import { computed, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { announceChange } from "../dom";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import TagList from "./TagList.vue";
import type { SongDetail, SongDetailsInput, SongTag } from "../types";
type Draft = Omit<
  SongDetailsInput,
  "youtubeUrl" | "spotifyUrl" | "songSelectUrl"
> & {
  youtubeUrl: string;
  spotifyUrl: string;
  songSelectUrl: string;
};
const props = defineProps<{
  song: SongDetail;
  /** All tags in use, loaded once by the song list. */
  knownTags: SongTag[];
  canEdit: boolean;
}>();
const emit = defineEmits<{ saved: [song: SongDetail] }>();
const { t } = useI18n();
const { run, busy, error, notice } = useTask();
const draft = ref<Draft>();
const form = useTemplateRef<HTMLFormElement>("form");
const tagOptions = ref<string[]>([]);
const typed = ref("");
const knownNames = computed(() => props.knownTags.map(({ name }) => name));

const links = computed(() =>
  [
    { label: "YouTube", href: props.song.youtubeUrl },
    { label: "Spotify", href: props.song.spotifyUrl },
    { label: "SongSelect", href: props.song.songSelectLink },
  ].filter((link): link is { label: string; href: string } => !!link.href),
);
const songSelectPlaceholder = computed(() =>
  props.song.ccli
    ? t("songs.details.songSelectForCcli", { ccli: props.song.ccli })
    : t("songs.details.songSelectPlaceholder"),
);

function open() {
  const { youtubeUrl, spotifyUrl, songSelectUrl, tags } = props.song;
  draft.value = {
    youtubeUrl: youtubeUrl ?? "",
    spotifyUrl: spotifyUrl ?? "",
    songSelectUrl: songSelectUrl ?? "",
    tags: tags.map(({ name }) => name),
  };
}

function filterTags(value: string, update: (callback: () => void) => void) {
  update(() => {
    const needle = songTagKey(value);
    tagOptions.value = knownNames.value.filter(
      (name) => !needle || songTagKey(name).includes(needle),
    );
  });
}

// Enter adds the typed tag. A known tag keeps its stored spelling.
function createTag(
  value: string,
  done: (item?: string, mode?: "add" | "add-unique" | "toggle") => void,
) {
  const key = songTagKey(value);
  if (
    !key ||
    !draft.value ||
    draft.value.tags.some((name) => songTagKey(name) === key)
  ) {
    done();
    return;
  }
  const known = knownNames.value.find((name) => songTagKey(name) === key);
  done(known ?? value.trim().replace(/\s+/gu, " "), "add-unique");
}

/** Hint for Enter when the typed text is neither known nor already chosen. */
const newTagHint = computed(() => {
  const key = songTagKey(typed.value);
  const isNew =
    !!key &&
    !knownNames.value.some((name) => songTagKey(name) === key) &&
    !draft.value?.tags.some((name) => songTagKey(name) === key);
  return isNew ? t("songs.details.newTag", { name: typed.value.trim() }) : "";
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
  <section class="song-details stack" :aria-label="$t('songs.details.title')">
    <template v-if="!draft">
      <div class="toolbar">
        <div class="song-details__summary">
          <div
            v-if="links.length"
            class="actions"
            :aria-label="$t('songs.details.links')"
          >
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
              :aria-label="$t('songs.details.newTab', { label: link.label })"
            />
          </div>
          <TagList :tags="song.tags" :label="$t('songs.details.tags')" />
          <p v-if="!links.length && !song.tags.length" class="small muted">
            {{ $t("songs.details.empty") }}
          </p>
          <p v-if="song.ccli" class="small muted">
            {{ $t("songs.details.ccli", { ccli: song.ccli }) }}
          </p>
        </div>
        <q-btn
          v-if="canEdit"
          flat
          no-caps
          color="primary"
          :label="$t('songs.details.edit')"
          :disable="busy"
          @click="open"
        />
      </div>
    </template>
    <form v-else ref="form" class="stack" @submit.prevent="save">
      <div class="fields">
        <label class="field">
          {{ $t("songs.details.youtube") }}
          <input
            v-model="draft.youtubeUrl"
            type="url"
            maxlength="500"
            :placeholder="$t('songs.details.youtubePlaceholder')"
          />
        </label>
        <label class="field">
          {{ $t("songs.details.spotify") }}
          <input
            v-model="draft.spotifyUrl"
            type="url"
            maxlength="500"
            :placeholder="$t('songs.details.spotifyPlaceholder')"
          />
        </label>
        <label class="field">
          {{ $t("songs.details.songSelect") }}
          <input
            v-model="draft.songSelectUrl"
            type="url"
            maxlength="500"
            :placeholder="songSelectPlaceholder"
          />
          <span v-if="song.ccli" class="hint">
            {{ $t("songs.details.songSelectHint", { ccli: song.ccli }) }}
          </span>
        </label>
      </div>
      <q-select
        v-model="draft.tags"
        :label="$t('songs.details.tags')"
        outlined
        dense
        multiple
        use-input
        use-chips
        input-debounce="0"
        new-value-mode="add-unique"
        :options="tagOptions"
        :max-values="30"
        :hint="$t('songs.details.tagHint')"
        @filter="filterTags"
        @new-value="createTag"
        @update:model-value="announceChange(form)"
        @input-value="typed = $event"
      >
        <template #no-option>
          <q-item v-if="newTagHint">
            <q-item-section>{{ newTagHint }}</q-item-section>
          </q-item>
        </template>
        <template #after-options>
          <q-item v-if="newTagHint">
            <q-item-section class="muted">{{ newTagHint }}</q-item-section>
          </q-item>
        </template>
      </q-select>
      <FormActions
        :label="$t('common.save')"
        :busy="busy"
        cancelable
        @cancel="draft = undefined"
      />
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
</style>

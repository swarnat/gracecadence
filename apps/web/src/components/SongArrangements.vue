<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from "vue";
import { arrangementSongBeamerFileName, dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result, saveDownload } from "../api";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import SongOrderEditor from "./SongOrderEditor.vue";
type SongDetail = z.infer<typeof dto.songDetail>;
const props = defineProps<{
  song: SongDetail;
  writable: boolean;
  simulated: boolean;
}>();
type Arrangement = z.infer<typeof dto.arrangementView>;
const rows = ref<Arrangement[]>([]);
const edit = ref<z.infer<typeof dto.arrangementInput> & { id?: string }>();
const variant = ref("");
const nameField = useTemplateRef<HTMLInputElement>("nameField");
const files = ref<Record<string, File | undefined>>({});
const { run, busy, error, notice } = useTask();
const keys = dto.arrangementInput.shape.defaultKey.options;
const params = (arrangementId: string) => ({
  path: { id: props.song.id, arrangementId },
});
async function load() {
  rows.value = await result(
    api.GET("/api/songs/{id}/arrangements", {
      params: { path: { id: props.song.id } },
    }),
  );
}
void run(load);
function open(row?: Arrangement) {
  if (row) {
    const { id, name, defaultKey, songBeamerVariant, verseOrder } = row;
    edit.value = {
      id,
      name,
      defaultKey,
      songBeamerVariant,
      verseOrder: verseOrder ? [...verseOrder] : undefined,
    };
  } else {
    const imported = props.song.originalVerseOrder.map(({ label }) => label);
    edit.value = {
      name: "",
      defaultKey: "C",
      songBeamerVariant: null,
      verseOrder: imported.length ? imported : undefined,
    };
  }
  variant.value = row?.songBeamerVariant ?? "";
  void nextTick(() => nameField.value?.focus());
}
function save() {
  return run(async () => {
    if (!edit.value) return;
    const { id, name, defaultKey, verseOrder } = edit.value;
    const body = {
      name,
      defaultKey,
      verseOrder,
      songBeamerVariant: variant.value.trim() || null,
    };
    if (id)
      await result(
        api.PATCH("/api/songs/{id}/arrangements/{arrangementId}", {
          params: params(id),
          body,
        }),
      );
    else
      await result(
        api.POST("/api/songs/{id}/arrangements", {
          params: { path: { id: props.song.id } },
          body,
        }),
      );
    edit.value = undefined;
    await load();
  }, "common.saved");
}
function download(id: string) {
  return run(async () => {
    const file = await result(
      api.GET("/api/songs/{id}/arrangements/{arrangementId}/songbeamer.sng", {
        params: params(id),
        parseAs: "blob",
      }),
    );
    saveDownload(file, arrangementSongBeamerFileName(id));
  });
}

function archive(id: string) {
  return run(async () => {
    await result(
      api.PATCH("/api/songs/{id}/arrangements/{arrangementId}/archive", {
        params: params(id),
      }),
    );
    await load();
  }, "common.saved");
}
function upload(id: string) {
  return run(async () => {
    const file = files.value[id];
    if (!file) return;
    const body = new FormData();
    body.set("file", file);
    await result(
      api.PUT("/api/songs/{id}/arrangements/{arrangementId}/score", {
        params: params(id),
        body: { file: file.name },
        bodySerializer: () => body,
      }),
    );
    files.value[id] = undefined;
    await load();
  }, "common.saved");
}
</script>

<template>
  <section class="stack song-arrangements" aria-label="Arrangements">
    <div class="toolbar">
      <h3>{{ $t("arrangements.title") }}</h3>
      <q-btn
        v-if="writable && !edit"
        outline
        color="primary"
        no-caps
        :label="$t('arrangements.add')"
        @click="open()"
      />
    </div>
    <div v-if="song.originalVerseOrder.length" class="original-verse-order">
      <h4>Originalreihenfolge</h4>
      <p>
        {{
          song.originalVerseOrder
            .map(({ label }) => label || "Leerer Eintrag")
            .join(" → ")
        }}
      </p>
      <p
        v-if="song.originalVerseOrder.some(({ position }) => position === null)"
        class="small original-order-warning"
      >
        Nicht zugeordnet:
        {{
          song.originalVerseOrder
            .filter(({ position }) => position === null)
            .map(({ label }) => label || "Leerer Eintrag")
            .join(", ")
        }}
      </p>
    </div>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <form v-if="edit && writable" class="stack" @submit.prevent="save">
      <label class="field"
        >{{ $t("arrangements.name")
        }}<input ref="nameField" v-model="edit.name" maxlength="150" required
      /></label>
      <label class="field"
        >{{ $t("arrangements.defaultKey")
        }}<select v-model="edit.defaultKey">
          <option v-for="key in keys" :key="key">{{ key }}</option>
        </select></label
      >
      <label class="field"
        >{{ $t("arrangements.variant")
        }}<input v-model="variant" maxlength="180"
      /></label>
      <SongOrderEditor v-model="edit.verseOrder" :song="song" />
      <div class="actions">
        <q-btn
          type="submit"
          color="primary"
          no-caps
          :label="$t('common.save')"
          :disable="busy"
        /><q-btn
          flat
          no-caps
          :label="$t('common.cancel')"
          @click="edit = undefined"
        />
      </div>
    </form>
    <p v-if="!busy && !rows.length && !edit" class="muted">
      Keine Arrangements vorhanden.
    </p>
    <article
      v-for="row in rows"
      :key="row.id"
      class="song-arrangement"
      :aria-label="row.name"
    >
      <header>
        <p>
          <strong>{{ row.name }}</strong> · {{ row.defaultKey }}
          <span v-if="row.archivedAt" class="muted"
            >· {{ $t("common.archived") }}</span
          ><br v-if="row.songBeamerVariant" />{{ row.songBeamerVariant }}
        </p>
        <p v-if="row.verseOrder?.length">{{ row.verseOrder.join(" → ") }}</p>
        <p v-else class="small muted">Keine Versfolge festgelegt.</p>
      </header>
      <div class="actions">
        <q-btn
          flat
          no-caps
          color="primary"
          :label="$t('arrangements.downloadSongBeamer')"
          :disable="busy"
          @click="download(row.id)"
        />
        <a
          v-if="row.hasScore && !simulated"
          :href="'/api/songs/' + song.id + '/arrangements/' + row.id + '/score'"
          >{{ $t("arrangements.download") }}</a
        >
        <q-btn
          v-if="writable && !row.archivedAt"
          flat
          no-caps
          :label="$t('common.edit')"
          @click="open(row)"
        /><q-btn
          v-if="writable && !row.archivedAt"
          flat
          no-caps
          :label="$t('common.archive')"
          @click="archive(row.id)"
        />
      </div>
      <form
        v-if="writable && !row.archivedAt"
        class="actions"
        @submit.prevent="upload(row.id)"
      >
        <label class="field"
          >{{ $t("arrangements.score")
          }}<input
            type="file"
            accept="application/pdf,.pdf"
            @change="
              files[row.id] = ($event.target as HTMLInputElement).files?.[0]
            " /></label
        ><q-btn
          type="submit"
          outline
          color="primary"
          no-caps
          :label="$t('arrangements.upload')"
          :disable="busy || !files[row.id]"
        />
      </form>
    </article>
  </section>
</template>

<style scoped>
.song-arrangements {
  overflow-wrap: anywhere;
}
.original-verse-order {
  background: var(--bg-subtle);
  border-radius: var(--radius-md);
  padding: var(--space-3);
}
.original-verse-order h4 {
  font: var(--text-field-label);
  margin: 0 0 var(--space-1);
}
.original-order-warning {
  color: var(--warning-ink);
  margin-top: var(--space-1);
}
.song-arrangement {
  display: grid;
  min-width: 0;
  gap: var(--space-2);
  border-block-start: 1px solid var(--border);
  padding-block-start: var(--space-3);
}
.song-arrangement input[type="file"] {
  width: 100%;
  min-width: 0;
}
.song-arrangement .field {
  min-width: 0;
}
</style>

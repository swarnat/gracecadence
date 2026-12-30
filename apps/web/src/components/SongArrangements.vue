<script setup lang="ts">
import {
  arrangementInput,
  arrangementSongBeamerFileName,
} from "@gemeinde/contracts/songs";
import { nextTick, ref, useTemplateRef } from "vue";
import { useI18n } from "vue-i18n";
import { api, result, saveDownload } from "../api";
import { useConfirm } from "../confirm";
import { chosenFiles } from "../dom";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import SongOrderEditor from "./SongOrderEditor.vue";
import type { ArrangementInput, ArrangementView, SongDetail } from "../types";
const props = defineProps<{
  song: SongDetail;
  writable: boolean;
  simulated: boolean;
}>();
const rows = ref<ArrangementView[]>([]);
const edit = ref<ArrangementInput & { id?: string }>();
const variant = ref("");
const nameField = useTemplateRef<HTMLInputElement>("nameField");
/** Renews the file field of an arrangement, which keeps an uploaded file. */
const uploads = ref<Record<string, number>>({});
const files = ref<Record<string, File | undefined>>({});
const { run, busy, error, notice } = useTask();
const { t } = useI18n();
const confirm = useConfirm();
const saved = "common.saved";
const keys = arrangementInput.shape.defaultKey.options;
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
function open(row?: ArrangementView) {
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
  }, saved);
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

async function archive({ id, name }: ArrangementView) {
  const confirmed = await confirm({
    title: t("arrangements.archiveTitle"),
    message: t("arrangements.archiveMessage", { name }),
    action: t("common.archive"),
    danger: true,
  });
  if (!confirmed) return;
  return run(async () => {
    await result(
      api.PATCH("/api/songs/{id}/arrangements/{arrangementId}/archive", {
        params: params(id),
      }),
    );
    await load();
  }, saved);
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
    uploads.value[id] = (uploads.value[id] ?? 0) + 1;
    await load();
  }, saved);
}
</script>

<template>
  <section
    class="stack song-arrangements"
    :aria-label="$t('arrangements.title')"
  >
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
      <h4>{{ $t("arrangements.original") }}</h4>
      <p>
        {{
          song.originalVerseOrder
            .map(({ label }) => label || $t("songs.order.emptyEntry"))
            .join(" → ")
        }}
      </p>
      <p
        v-if="song.originalVerseOrder.some(({ position }) => position === null)"
        class="small original-order-warning"
      >
        {{ $t("arrangements.unassigned") }}
        {{
          song.originalVerseOrder
            .filter(({ position }) => position === null)
            .map(({ label }) => label || $t("songs.order.emptyEntry"))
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
      <FormActions
        :label="$t('common.save')"
        :busy="busy"
        cancelable
        @cancel="edit = undefined"
      />
    </form>
    <p v-if="!busy && !rows.length && !edit" class="muted">
      {{ $t("arrangements.none") }}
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
        <p v-else class="small muted">{{ $t("songs.order.none") }}</p>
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
          @click="archive(row)"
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
            :key="uploads[row.id]"
            type="file"
            accept="application/pdf,.pdf"
            @change="files[row.id] = chosenFiles($event)[0]" /></label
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
  background: var(--surface-2);
  border-radius: var(--radius-md);
  padding: var(--space-3);
}
.original-verse-order h4 {
  font: var(--type-label);
  margin: 0 0 var(--space-1);
}
.original-order-warning {
  color: var(--warning);
  margin-top: var(--space-1);
}
.song-arrangement {
  display: grid;
  min-width: 0;
  gap: var(--space-2);
  border-block-start: 1px solid var(--line);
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

<script setup lang="ts">
import { imageFileLimit } from "@gemeinde/contracts/images";
import { computed, ref, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { chosenFiles } from "../../dom";
import { useLatest } from "../../latest";
import { useTask } from "../../task";
import type { Image, ImageFolder, ImagePage } from "../../types";
import { uploadEach } from "../../uploads";
import Feedback from "../Feedback.vue";
import PageButtons from "../PageButtons.vue";
import FolderDialog from "./FolderDialog.vue";
import ImageDialog from "./ImageDialog.vue";
import ImageThumbnail from "./ImageThumbnail.vue";

/** The image folder of a group: upload, sort and delete. */
const props = defineProps<{ groupId: string }>();
/** Empty for the images outside of any folder. */
const folderId = defineModel<string>("folderId", { default: "" });
/** With this, a click chooses an image instead of opening it. */
const chosen = defineModel<Image[]>("chosen");
const { t } = useI18n();
const { run, busy, error, notice } = useTask();
const limit = imageFileLimit / (1024 * 1024);
const page = ref(1);
const list = ref<ImagePage>();
const opened = ref<Image>();
const failures = ref<string[]>([]);
const uploading = ref(0);
/** The folder in the dialog; an empty object stands for a new one. */
const editedFolder = ref<{ folder?: ImageFolder }>();
const picker = useTemplateRef<HTMLInputElement>("picker");
const folder = computed(() =>
  list.value?.folders.find(({ id }) => id === folderId.value),
);

const latest = useLatest((signal) =>
  result(
    api.GET("/api/images", {
      params: {
        query: {
          groupId: props.groupId,
          folderId: folderId.value || undefined,
          page: page.value,
        },
      },
      signal,
    }),
  ),
);
async function load(): Promise<void> {
  const loaded = await latest.run();
  if (!loaded) return;
  if (!loaded.images.length && page.value > 1) {
    page.value--;
    return load();
  }
  list.value = loaded;
}
function show(next: number) {
  page.value = next;
  return run(load);
}
watch(
  () => props.groupId,
  () => {
    list.value = undefined;
  },
);
watch([() => props.groupId, folderId], () => show(1), { immediate: true });

type Destination = { groupId: string; folderId: string };
async function send(file: File, destination: Destination) {
  if (file.size > imageFileLimit)
    throw new Error(t("images.tooLarge", { limit }));
  const { groupId } = destination;
  const body = new FormData();
  body.append("groupId", groupId);
  if (destination.folderId) body.append("folderId", destination.folderId);
  body.append("image", file);
  await result(
    api.POST("/api/images", {
      body: { groupId, image: file.name },
      bodySerializer: () => body,
    }),
  );
}
async function upload(event: Event) {
  const files = chosenFiles(event);
  if (picker.value) picker.value.value = "";
  if (!files.length) return;
  // All files go where they were chosen for, even if another folder opens.
  const destination = { groupId: props.groupId, folderId: folderId.value };
  await run(async () => {
    failures.value = [];
    uploading.value = files.length;
    try {
      failures.value = await uploadEach(
        files,
        (file) => send(file, destination),
        t("images.uploadFailed"),
      );
    } finally {
      uploading.value = 0;
    }
    page.value = 1;
    await load();
    if (!failures.value.length) notice.value = t("images.uploaded");
  });
}
function open(image: Image) {
  if (!chosen.value) opened.value = image;
  else if (isChosen(image))
    chosen.value = chosen.value.filter(({ id }) => id !== image.id);
  else chosen.value = [...chosen.value, image];
}
const isChosen = (image: Image) =>
  chosen.value?.some(({ id }) => id === image.id);
function changed(message: string) {
  opened.value = undefined;
  return run(load, message);
}
function folderSaved(id: string) {
  editedFolder.value = undefined;
  // Another folder loads by itself.
  if (folderId.value === id) void run(load, "common.saved");
  else folderId.value = id;
}
function folderDeleted() {
  editedFolder.value = undefined;
  folderId.value = "";
}
</script>

<template>
  <section class="stack" :aria-label="$t('images.title')">
    <div class="toolbar">
      <div class="actions" role="group" :aria-label="$t('images.folders')">
        <q-btn
          v-for="entry in [
            { id: '', name: $t('images.noFolder') },
            ...(list?.folders ?? []),
          ]"
          :key="entry.id"
          no-caps
          unelevated
          :outline="entry.id !== folderId"
          color="primary"
          :label="
            'images' in entry ? `${entry.name} (${entry.images})` : entry.name
          "
          :aria-pressed="entry.id === folderId"
          @click="folderId = entry.id"
        />
      </div>
      <div v-if="list?.canEdit" class="actions">
        <q-btn
          v-if="folder"
          flat
          no-caps
          :label="$t('images.editFolder')"
          @click="editedFolder = { folder }"
        />
        <q-btn
          flat
          no-caps
          :label="$t('images.newFolder')"
          @click="editedFolder = {}"
        />
        <q-btn
          color="primary"
          no-caps
          :label="$t('images.upload')"
          :disable="busy"
          @click="picker?.click()"
        />
        <input
          ref="picker"
          type="file"
          hidden
          accept="image/jpeg,image/png,image/webp"
          multiple
          @change="upload"
        />
      </div>
    </div>
    <p v-if="list?.canEdit" class="small muted">
      {{ $t("images.uploadHint", { limit }) }}
    </p>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <p v-if="uploading" role="status">
      {{ $t("images.uploading", { count: uploading }) }}
    </p>
    <ul v-if="failures.length" class="error" role="alert">
      <li v-for="(message, index) in failures" :key="index">{{ message }}</li>
    </ul>
    <ul v-if="list?.images.length" class="grid">
      <li v-for="image in list.images" :key="image.id">
        <button
          type="button"
          class="tile"
          :class="{ chosen: isChosen(image) }"
          :aria-pressed="chosen && isChosen(image)"
          @click="open(image)"
        >
          <ImageThumbnail :image="image" />
          <span class="small">{{ image.name }}</span>
        </button>
      </li>
    </ul>
    <p v-else-if="list && !busy" class="muted">{{ $t("images.empty") }}</p>
    <PageButtons
      v-if="list"
      :page="page"
      :has-more="list.hasMore"
      :busy="busy"
      @page="show"
    />
    <ImageDialog
      v-if="opened && list"
      :image="opened"
      :folders="list.folders"
      :can-edit="list.canEdit"
      @saved="changed('common.saved')"
      @deleted="changed('images.deleted')"
      @close="opened = undefined"
    />
    <FolderDialog
      v-if="editedFolder"
      :group-id="groupId"
      :folder="editedFolder.folder"
      @saved="folderSaved"
      @deleted="folderDeleted"
      @close="editedFolder = undefined"
    />
  </section>
</template>

<style scoped>
.grid {
  display: grid;
  gap: var(--space-3);
  grid-template-columns: repeat(auto-fill, minmax(min(45%, 11rem), 1fr));
  list-style: none;
  margin: 0;
  padding: 0;
}
.tile {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  color: var(--text);
  cursor: pointer;
  display: grid;
  gap: var(--space-2);
  overflow-wrap: anywhere;
  padding: var(--space-2);
  text-align: left;
  width: 100%;
}
.tile.chosen {
  border-color: var(--primary);
  outline: 2px solid var(--primary);
}
.tile:hover {
  background: var(--surface-2);
}
</style>

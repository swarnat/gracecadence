<script setup lang="ts">
import { reactive } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import { imageUrl } from "../../image-url";
import { useTask } from "../../task";
import type { Image, ImageFolder } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";

/** Shows one image large, to rename, move or delete it. */
const props = defineProps<{
  image: Image;
  folders: readonly ImageFolder[];
  canEdit: boolean;
}>();
const emit = defineEmits<{ saved: []; deleted: []; close: [] }>();
const { t } = useI18n();
const confirm = useConfirm();
const { run, busy, error } = useTask();
const draft = reactive({
  name: props.image.name,
  folderId: props.image.folderId ?? "",
});
const path = { id: props.image.id };

const save = () =>
  run(async () => {
    await result(
      api.PATCH("/api/images/{id}", {
        params: { path },
        body: { name: draft.name, folderId: draft.folderId || null },
      }),
    );
    emit("saved");
  });
/** What the deletion means, naming the texts that show the image. */
async function consequence() {
  const uses = await result(
    api.GET("/api/images/{id}/uses", { params: { path } }),
  );
  const gone = t("images.deleteConsequence", { name: props.image.name });
  if (!uses.length) return gone;
  const titles = uses.map(({ title }) => `„${title}“`).join(", ");
  return `${gone} ${t("images.usedIn", { titles })}`;
}
async function remove() {
  let message = "";
  await run(async () => {
    message = await consequence();
  });
  if (!message) return;
  const confirmed = await confirm({
    title: t("images.confirmDelete"),
    message,
    action: t("common.delete"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(api.DELETE("/api/images/{id}", { params: { path } }));
    emit("deleted");
  });
}
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel dialog-panel--wide">
      <form class="stack" @submit.prevent="save">
        <h2>{{ canEdit ? $t("images.edit") : image.name }}</h2>
        <Feedback :error="error" :busy="busy" />
        <img
          class="preview"
          :src="imageUrl(image.id)"
          :width="image.width"
          :height="image.height"
          :alt="image.name"
        />
        <div v-if="canEdit" class="fields">
          <label class="field"
            >{{ $t("images.name") }}
            <input v-model="draft.name" maxlength="150" required />
            <small>{{ $t("images.nameHint") }}</small>
          </label>
          <label v-if="folders.length" class="field"
            >{{ $t("images.folder") }}
            <select v-model="draft.folderId">
              <option value="">{{ $t("images.noFolder") }}</option>
              <option
                v-for="folder in folders"
                :key="folder.id"
                :value="folder.id"
              >
                {{ folder.name }}
              </option>
            </select>
          </label>
        </div>
        <FormActions
          v-if="canEdit"
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="emit('close')"
        >
          <q-btn
            flat
            no-caps
            color="negative"
            :label="$t('common.delete')"
            :disable="busy"
            @click="remove"
          />
        </FormActions>
      </form>
    </q-card>
  </FormDialog>
</template>

<style scoped>
.preview {
  background: var(--surface-2);
  border-radius: var(--radius-md);
  display: block;
  height: auto;
  margin: 0 auto;
  max-height: 55vh;
  max-width: 100%;
  object-fit: contain;
  width: auto;
}
</style>

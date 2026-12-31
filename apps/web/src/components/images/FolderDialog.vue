<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { ImageFolder } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";

/** Adds a folder, or renames or deletes the given one. */
const props = defineProps<{ groupId: string; folder?: ImageFolder }>();
const emit = defineEmits<{
  saved: [id: string];
  deleted: [];
  close: [];
}>();
const { run, busy, error } = useTask();
const name = ref(props.folder?.name ?? "");

const save = () =>
  run(async () => {
    const body = { name: name.value };
    if (!props.folder) {
      const { id } = await result(
        api.POST("/api/images/folders", {
          body: { ...body, groupId: props.groupId },
        }),
      );
      emit("saved", id);
      return;
    }
    const { id } = props.folder;
    await result(
      api.PATCH("/api/images/folders/{id}", { params: { path: { id } }, body }),
    );
    emit("saved", id);
  });
const remove = (id: string) =>
  run(async () => {
    await result(
      api.DELETE("/api/images/folders/{id}", { params: { path: { id } } }),
    );
    emit("deleted");
  });
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(folder ? "images.editFolder" : "images.newFolder") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("images.folderName") }}
          <input v-model="name" maxlength="80" required autofocus
        /></label>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="emit('close')"
        >
          <q-btn
            v-if="folder"
            flat
            no-caps
            color="negative"
            :label="$t('images.deleteFolder')"
            :disable="busy"
            @click="remove(folder.id)"
          />
        </FormActions>
      </form>
    </q-card>
  </FormDialog>
</template>

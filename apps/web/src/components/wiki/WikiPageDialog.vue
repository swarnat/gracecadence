<script setup lang="ts">
import {
  isEmptyRichText,
  paragraphs,
  type RichText,
} from "@gemeinde/contracts/rich-text";
import { defineAsyncComponent, ref, shallowRef } from "vue";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { WikiPage } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";

const RichTextEditor = defineAsyncComponent(
  () => import("../rich-text/RichTextEditor.vue"),
);

/** Writes a new page of an area or changes one. */
const props = defineProps<{
  area: { id: string; groupId: string | null };
  categories: readonly { id: string; name: string }[];
  page?: WikiPage;
}>();
const emit = defineEmits<{ saved: [id: string]; close: [] }>();
const { run, busy, error } = useTask();
const title = ref(props.page?.title ?? "");
const categoryId = ref(props.page?.category?.id ?? null);
const text = shallowRef<RichText>(props.page?.text ?? paragraphs(""));

async function store() {
  const body = {
    title: title.value,
    categoryId: categoryId.value,
    text: text.value,
  };
  if (!props.page) {
    const { id } = await result(
      api.POST("/api/wiki/pages", { body: { ...body, areaId: props.area.id } }),
    );
    return id;
  }
  const { id, revision } = props.page;
  await result(
    api.PATCH("/api/wiki/pages/{id}", {
      params: { path: { id } },
      body: { ...body, revision },
    }),
  );
  return id;
}
const save = () =>
  run(async () => {
    emit("saved", await store());
  });
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel dialog-panel--wide">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(page ? "wiki.editPage" : "wiki.newPage") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("wiki.name") }}
          <input v-model="title" maxlength="150" required
        /></label>
        <label v-if="categories.length" class="field"
          >{{ $t("wiki.category") }}
          <select v-model="categoryId">
            <option :value="null">{{ $t("wiki.noCategory") }}</option>
            <option
              v-for="category in categories"
              :key="category.id"
              :value="category.id"
            >
              {{ category.name }}
            </option>
          </select></label
        >
        <RichTextEditor
          v-model="text"
          :label="$t('wiki.text')"
          :image-group-id="area.groupId ?? undefined"
        />
        <small class="muted">{{ $t("wiki.savesVersion") }}</small>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          :disabled="isEmptyRichText(text)"
          cancelable
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

<script setup lang="ts">
import {
  documentCoverLimit,
  documentPdfLimit,
} from "@gemeinde/contracts/documents";
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { berlinDay } from "../date";
import { chosenFiles } from "../dom";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import FormDialog from "./FormDialog.vue";
import type { DocumentItem, DocumentSeries } from "../types";

const open = defineModel<boolean>({ required: true });
const props = defineProps<{
  /** Series of a new document; empty for single documents. */
  series?: DocumentSeries;
  /** Draft to edit; without it the dialog uploads a new document. */
  document?: DocumentItem;
}>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const { run, error, busy } = useTask();
const form = ref({ title: "", issueDate: "" });
const pdf = ref<File>();
const cover = ref<File>();

watch(open, (visible) => {
  if (!visible) return;
  error.value = "";
  form.value = {
    title: props.document?.title ?? "",
    issueDate: props.document?.issueDate ?? berlinDay(),
  };
  pdf.value = undefined;
  cover.value = undefined;
});

function checkFiles() {
  if (pdf.value && pdf.value.size > documentPdfLimit)
    throw new Error(t("documents.pdfTooLarge"));
  if (cover.value && cover.value.size > documentCoverLimit)
    throw new Error(t("documents.coverTooLarge"));
}

function save() {
  const id = props.document?.id;
  const seriesId = props.series?.id;
  const fields = {
    ...form.value,
    pdf: pdf.value?.name,
    cover: cover.value?.name,
  };
  return run(async () => {
    checkFiles();
    const file = pdf.value;
    const body = new FormData();
    body.append("title", fields.title);
    body.append("issueDate", fields.issueDate);
    if (!id && seriesId) body.append("seriesId", seriesId);
    if (file) body.append("pdf", file);
    if (cover.value) body.append("cover", cover.value);
    const bodySerializer = () => body;
    if (id)
      await result(
        api.PATCH("/api/documents/{id}", {
          params: { path: { id } },
          body: fields,
          bodySerializer,
        }),
      );
    else {
      if (!file) throw new Error(t("documents.pdfMissing"));
      await result(
        api.POST("/api/documents", {
          body: { ...fields, seriesId, pdf: file.name },
          bodySerializer,
        }),
      );
    }
    open.value = false;
    emit("saved");
  }, "common.saved");
}
</script>

<template>
  <FormDialog v-model="open" :busy="busy">
    <q-card class="panel dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>
          {{ document ? $t("documents.editDraft") : $t("documents.upload") }}
        </h2>
        <p class="muted">{{ series?.name ?? $t("documents.single") }}</p>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("documents.documentTitle") }}
          <input v-model="form.title" required maxlength="150"
        /></label>
        <label class="field"
          >{{ $t("documents.issueDate") }}
          <input v-model="form.issueDate" required type="date"
        /></label>
        <label class="field"
          >{{ $t("documents.pdf") }}
          <input
            type="file"
            accept="application/pdf,.pdf"
            :required="!document"
            @change="pdf = chosenFiles($event)[0]"
          />
        </label>
        <label class="field"
          >{{ $t("documents.cover") }}
          <input
            type="file"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            :required="!!series && !document"
            @change="cover = chosenFiles($event)[0]"
          />
        </label>
        <p v-if="document" class="muted">{{ $t("documents.keepFile") }}</p>
        <FormActions
          :label="$t('documents.saveDraft')"
          :busy="busy"
          cancelable
          @cancel="open = false"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

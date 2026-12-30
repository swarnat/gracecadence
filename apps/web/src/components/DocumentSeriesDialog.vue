<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result } from "../api";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import FormDialog from "./FormDialog.vue";
import type { DocumentSeries } from "../types";

const open = defineModel<boolean>({ required: true });
/** Series to rename; without it the dialog creates a new series. */
const props = defineProps<{ series?: DocumentSeries }>();
const emit = defineEmits<{ saved: [series: DocumentSeries] }>();
const { run, error, busy } = useTask();
const form = ref({ name: "", slug: "" });

watch(open, (visible) => {
  if (!visible) return;
  error.value = "";
  form.value = {
    name: props.series?.name ?? "",
    slug: props.series?.slug ?? "",
  };
});

function save() {
  const id = props.series?.id;
  const { name, slug } = form.value;
  return run(async () => {
    const saved = id
      ? await result(
          api.PATCH("/api/document-series/{id}", {
            params: { path: { id } },
            body: { name },
          }),
        )
      : await result(
          api.POST("/api/document-series", { body: { name, slug } }),
        );
    open.value = false;
    emit("saved", saved);
  }, "common.saved");
}
</script>

<template>
  <FormDialog v-model="open" :busy="busy">
    <q-card class="panel dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>
          {{
            series ? $t("documents.renameSeries") : $t("documents.addSeries")
          }}
        </h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("documents.seriesName") }}
          <input v-model="form.name" required maxlength="150"
        /></label>
        <label v-if="!series" class="field"
          >{{ $t("documents.slug") }}
          <input
            v-model="form.slug"
            required
            maxlength="80"
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            :placeholder="$t('documents.slugPlaceholder')"
            aria-describedby="slug-hint"
          />
          <small id="slug-hint">{{ $t("documents.slugHint") }}</small>
        </label>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="open = false"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

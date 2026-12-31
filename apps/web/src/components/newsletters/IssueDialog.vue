<script setup lang="ts">
import {
  isEmptyRichText,
  paragraphs,
  type RichText,
} from "@gemeinde/contracts/rich-text";
import { defineAsyncComponent, ref, shallowRef } from "vue";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { Newsletter, NewsletterIssue } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import RichTextView from "../rich-text/RichTextView.vue";

const RichTextEditor = defineAsyncComponent(
  () => import("../rich-text/RichTextEditor.vue"),
);

/** Writes an issue as a draft, or shows one that went out. */
const props = defineProps<{
  newsletter: Newsletter;
  issue?: NewsletterIssue;
}>();
const emit = defineEmits<{ saved: []; close: [] }>();
const { run, busy, error } = useTask();
const locked = !!props.issue && props.issue.state !== "DRAFT";
const subject = ref(props.issue?.subject ?? "");
const text = shallowRef<RichText>(props.issue?.text ?? paragraphs(""));
const save = () =>
  run(async () => {
    const body = { subject: subject.value, text: text.value };
    const { issue, newsletter } = props;
    if (issue)
      await result(
        api.PATCH("/api/newsletter-issues/{id}", {
          params: { path: { id: issue.id } },
          body: { ...body, revision: issue.revision },
        }),
      );
    else
      await result(
        api.POST("/api/newsletters/{id}/issues", {
          params: { path: { id: newsletter.id } },
          body,
        }),
      );
    emit("saved");
  });
</script>

<template>
  <q-dialog v-if="locked && issue" model-value @hide="emit('close')">
    <q-card class="dialog-panel dialog-panel--wide stack">
      <h2>{{ issue.subject }}</h2>
      <RichTextView :text="issue.text" />
      <div class="actions">
        <q-btn v-close-popup flat no-caps :label="$t('common.close')" />
      </div>
    </q-card>
  </q-dialog>
  <FormDialog
    v-else
    :busy="busy"
    model-value
    @update:model-value="emit('close')"
  >
    <q-card class="dialog-panel dialog-panel--wide">
      <form class="stack" @submit.prevent="save">
        <h2>
          {{ $t(issue ? "newsletters.editIssue" : "newsletters.newIssue") }}
        </h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("newsletters.subject") }}
          <input v-model="subject" maxlength="150" required
        /></label>
        <RichTextEditor
          v-model="text"
          :label="$t('newsletters.text')"
          :image-group-id="newsletter.groupId ?? undefined"
        />
        <FormActions
          :label="$t('newsletters.saveDraft')"
          :busy="busy"
          :disabled="isEmptyRichText(text)"
          cancelable
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

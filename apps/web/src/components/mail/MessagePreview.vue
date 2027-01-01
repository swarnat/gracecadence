<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api, result } from "../../api";
import { useLatest } from "../../latest";
import { personChoices } from "../../option-search";
import { useTask } from "../../task";
import type { MessageChannel, MessagePreview, Recipient } from "../../types";
import Feedback from "../Feedback.vue";
import SearchSelect from "../SearchSelect.vue";

/** Shows the message as one of the recipients would get it. */
const props = defineProps<{
  channel: MessageChannel;
  recipients: Recipient[];
  subject: string;
  text: string;
}>();
const { run, busy, error } = useTask();
const chosen = ref("");
/** The first recipient, until somebody else is chosen. */
const personId = computed(
  () =>
    (
      props.recipients.find(({ id }) => id === chosen.value) ??
      props.recipients[0]
    )?.id ?? "",
);
const preview = ref<MessagePreview>();
const latest = useLatest((signal) => {
  const { channel, subject, text } = props;
  return result(
    api.POST("/api/mail/preview", {
      body: { channel, subject, text, personId: personId.value },
      signal,
    }),
  );
});
// An answer for what the form said before must not appear.
watch(
  () => [props.channel, props.subject, props.text, personId.value],
  () => {
    latest.abort();
    preview.value = undefined;
  },
);
const show = () =>
  run(async () => {
    preview.value = await latest.run();
  });
</script>

<template>
  <fieldset class="stack preview">
    <legend>{{ $t("mail.preview") }}</legend>
    <Feedback :error="error" :busy="busy" />
    <SearchSelect
      :model-value="personId"
      :label="$t('mail.previewFor')"
      :choices="personChoices(recipients)"
      @update:model-value="chosen = $event"
    />
    <div>
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('mail.showPreview')"
        :disable="busy || !personId || !subject || !text"
        @click="show"
      />
    </div>
    <div v-if="preview" class="stack" role="status">
      <p class="text muted">
        {{ preview.to ?? $t("mail.noAddress") }}
      </p>
      <strong>{{ preview.subject }}</strong>
      <p class="text">{{ preview.text }}</p>
      <p v-if="preview.missing.length" class="text">
        {{ $t("mail.missing", { fields: preview.missing.join(", ") }) }}
      </p>
    </div>
  </fieldset>
</template>

<style scoped>
.preview {
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  margin: 0;
  padding: var(--space-3);
}
.text {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { MailTemplate, MessageChannel, Recipient } from "../../types";
import Feedback from "../Feedback.vue";
import MessagePreview from "./MessagePreview.vue";
import RecipientPicker from "./RecipientPicker.vue";

/** Writes a mail or letters to chosen people. */
const props = defineProps<{ templates: MailTemplate[] }>();
const emit = defineEmits<{ sent: [] }>();
const session = useSession();
const { t } = useI18n();
const { run, error, busy, notice } = useTask();
const channel = ref<MessageChannel>("EMAIL");
const letters = computed(() => channel.value === "LETTER");
const recipients = ref<Recipient[]>([]);
const templateId = ref("");
const subject = ref("");
const text = ref("");
const writable = computed(() => !session.readOnly);
const placeholders = computed(() =>
  ["Vorname", "Nachname", "Email", "Telefon", "Anschrift", "Geburtsdatum"]
    .map((name) => `{{${name}}}`)
    .join(", "),
);

function chooseTemplate() {
  const item = props.templates.find(({ id }) => id === templateId.value);
  subject.value = item?.subject ?? "";
  text.value = item?.text ?? "";
}
function send() {
  if (busy.value || !recipients.value.length) return;
  const body = {
    personIds: recipients.value.map(({ id }) => id),
    subject: subject.value,
    text: text.value,
  };
  return run(
    async () => {
      if (letters.value) await result(api.POST("/api/mail/letters", { body }));
      else await result(api.POST("/api/mail/messages", { body }));
      subject.value = "";
      text.value = "";
      recipients.value = [];
      templateId.value = "";
      emit("sent");
    },
    letters.value ? "mail.lettersQueued" : "mail.sent",
  );
}
</script>

<template>
  <section class="panel stack" :aria-label="$t('mail.write')">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <label class="field channel"
      >{{ $t("mail.channel") }}
      <select v-model="channel">
        <option value="EMAIL">{{ $t("mail.channels.EMAIL") }}</option>
        <option value="LETTER">{{ $t("mail.channels.LETTER") }}</option>
      </select>
    </label>
    <h2>{{ $t("mail.recipients") }}</h2>
    <RecipientPicker v-model="recipients" :channel="channel" />
    <form class="stack" @submit.prevent="send">
      <h2>{{ $t("mail.text") }}</h2>
      <label class="field"
        >{{ $t("mail.template") }}
        <select v-model="templateId" @change="chooseTemplate">
          <option value="">{{ $t("common.none") }}</option>
          <option v-for="item in templates" :key="item.id" :value="item.id">
            {{ item.name }}
          </option>
        </select></label
      >
      <label class="field"
        >{{ $t("mail.subject") }}
        <input v-model="subject" required maxlength="150" :readonly="!writable"
      /></label>
      <label class="field"
        >{{ $t("mail.text") }}
        <textarea
          v-model="text"
          required
          maxlength="10000"
          :readonly="!writable"
        />
      </label>
      <p class="muted">
        {{ t("mail.placeholders", { list: placeholders }) }}
      </p>
      <MessagePreview
        v-if="recipients.length"
        :channel="channel"
        :recipients="recipients"
        :subject="subject"
        :text="text"
      />
      <div v-if="writable">
        <q-btn
          type="submit"
          no-caps
          color="primary"
          :label="$t(letters ? 'mail.createLetters' : 'mail.send')"
          :disable="busy || !recipients.length"
        />
      </div>
    </form>
  </section>
</template>

<style scoped>
.channel {
  max-width: 20rem;
}
</style>

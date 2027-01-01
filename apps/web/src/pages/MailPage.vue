<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import MailTemplates from "../components/mail/MailTemplates.vue";
import MessageForm from "../components/mail/MessageForm.vue";
import SentMessages from "../components/mail/SentMessages.vue";
import PageHeading from "../components/PageHeading.vue";
import { useSession } from "../session";
import { useTask } from "../task";
import type { MailTemplate } from "../types";

const session = useSession();
const { run, error, busy } = useTask();
const templates = ref<MailTemplate[]>([]);
const sent = ref(0);
async function loadTemplates() {
  templates.value = await result(api.GET("/api/mail/templates"));
}
void run(loadTemplates);
</script>

<template>
  <PageHeading :title="$t('mail.title')" :summary="$t('mail.summary')" />
  <div class="stack">
    <Feedback :error="error" :busy="busy" />
    <template v-if="session.has('mail.send')">
      <MessageForm :templates="templates" @sent="sent++" />
      <SentMessages :sent="sent" />
    </template>
    <MailTemplates
      v-if="session.has('mail.template.manage')"
      :templates="templates"
      :reload="loadTemplates"
    />
  </div>
</template>

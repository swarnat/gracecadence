<script setup lang="ts">
import { onScopeDispose, ref, watch } from "vue";
import { api, result } from "../../api";
import { dateTime } from "../../date";
import { useLatest } from "../../latest";
import { useTask } from "../../task";
import type { SentMessage, SentMessageDetails } from "../../types";
import Feedback from "../Feedback.vue";
import PageButtons from "../PageButtons.vue";

/** What the person sent, with the state of every mail and the letters. */
const props = defineProps<{
  /** Rises with every new message. */ sent: number;
}>();
const { run, busy, error } = useTask();
const messages = ref<SentMessage[]>();
const hasMore = ref(false);
const page = ref(1);
const details = ref<SentMessageDetails>();
const states = ["SENT", "WAITING", "FAILED", "CANCELED"] as const;

/** Mails and letters take a moment; look again until they are done. */
const pause = 3000;
const attempts = 40;
let timer: ReturnType<typeof setTimeout> | undefined;
onScopeDispose(() => clearTimeout(timer));

const latest = useLatest((signal) =>
  result(
    api.GET("/api/mail/messages", {
      params: { query: { page: page.value } },
      signal,
    }),
  ),
);
const isPending = ({ letters, deliveries }: SentMessage) =>
  letters === "WAITING" || !!deliveries.WAITING;
const readDetails = (id: string) =>
  result(api.GET("/api/mail/messages/{id}", { params: { path: { id } } }));
async function load(left = attempts) {
  clearTimeout(timer);
  const loaded = await latest.run();
  if (!loaded) return;
  const open = details.value?.id;
  // The states of an open entry change together with the counts.
  if (
    open &&
    messages.value?.some((entry) => entry.id === open && isPending(entry))
  ) {
    const fresh = await readDetails(open);
    if (details.value?.id === open) details.value = fresh;
  }
  messages.value = loaded.messages;
  hasMore.value = loaded.hasMore;
  if (left && loaded.messages.some(isPending))
    timer = setTimeout(() => void run(() => load(left - 1)), pause);
}
function show(next: number) {
  page.value = next;
  details.value = undefined;
  return run(() => load());
}
watch(
  () => props.sent,
  () => void show(1),
  { immediate: true },
);
const toggle = (id: string) =>
  run(async () => {
    if (details.value?.id === id) {
      details.value = undefined;
      return;
    }
    details.value = await readDetails(id);
  });
</script>

<template>
  <section class="panel stack" :aria-label="$t('mail.log')">
    <h2>{{ $t("mail.log") }}</h2>
    <Feedback :error="error" :busy="busy" />
    <p v-if="messages && !messages.length" class="muted">
      {{ $t("mail.logEmpty") }}
    </p>
    <article
      v-for="message in messages"
      :key="message.id"
      class="stack entry"
      :aria-label="message.subject"
    >
      <div>
        <strong>{{ message.subject }}</strong>
        <div class="muted">
          {{ dateTime(message.createdAt) }} ·
          {{ $t("mail.channels." + message.channel) }} ·
          {{ $t("mail.recipientCount", { count: message.recipients }) }}
        </div>
      </div>
      <div class="actions">
        <template v-for="state in states" :key="state">
          <span v-if="message.deliveries[state]">{{
            $t("mail.stateCount", {
              count: message.deliveries[state],
              state: $t("mail.states." + state),
            })
          }}</span>
        </template>
        <a
          v-if="message.letters === 'READY'"
          :href="`/api/mail/letters/${message.id}/serienbriefe.pdf`"
          download="serienbriefe.pdf"
          >{{ $t("mail.download") }}</a
        >
        <span v-else-if="message.letters" class="muted">{{
          $t("mail.letters." + message.letters)
        }}</span>
        <q-btn
          flat
          no-caps
          color="primary"
          :label="$t('mail.details')"
          :aria-expanded="details?.id === message.id"
          @click="toggle(message.id)"
        />
      </div>
      <template v-if="details?.id === message.id">
        <p class="text">{{ details.text }}</p>
        <ul>
          <li v-for="(entry, index) in details.recipients" :key="index">
            {{
              entry.person
                ? entry.person.firstName + " " + entry.person.lastName
                : $t("mail.hiddenPerson")
            }}<template v-if="entry.state">
              · {{ $t("mail.states." + entry.state) }}</template
            >
          </li>
        </ul>
      </template>
    </article>
    <PageButtons :page="page" :has-more="hasMore" :busy="busy" @page="show" />
  </section>
</template>

<style scoped>
.entry {
  border-top: 1px solid var(--line);
  padding-top: var(--space-3);
}
.text {
  margin: 0;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
</style>

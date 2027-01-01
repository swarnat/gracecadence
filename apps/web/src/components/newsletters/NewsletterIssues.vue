<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import { dateTime } from "../../date";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type {
  Newsletter,
  NewsletterIssue,
  NewsletterIssueList,
} from "../../types";
import Feedback from "../Feedback.vue";
import PageButtons from "../PageButtons.vue";
import IssueDialog from "./IssueDialog.vue";

/** Writes, tests and sends the issues of a newsletter. */
const props = defineProps<{ newsletter: Newsletter }>();
type Issue = NewsletterIssueList["issues"][number];
const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error, notice } = useTask();
const list = ref<NewsletterIssueList>();
const page = ref(1);
/** The issue in the dialog; "new" for another one. */
const open = ref<NewsletterIssue | "new">();
const subscribers = computed(() =>
  t("newsletters.subscribers", props.newsletter.subscribers),
);
const canSend = computed(
  () => !session.readOnly && !props.newsletter.archivedAt,
);

async function load(target = page.value) {
  list.value = await result(
    api.GET("/api/newsletters/{id}/issues", {
      params: { path: { id: props.newsletter.id }, query: { page: target } },
    }),
  );
  page.value = target;
}
void run(load);
const at = ({ id }: Issue) => ({ params: { path: { id } } });
const show = (issue: Issue) =>
  run(async () => {
    open.value = await result(
      api.GET("/api/newsletter-issues/{id}", at(issue)),
    );
  });
function saved() {
  open.value = undefined;
  return run(load, "common.saved");
}
const test = (issue: Issue) =>
  run(async () => {
    await result(api.POST("/api/newsletter-issues/{id}/test", at(issue)));
  }, "newsletters.tested");
async function send(issue: Issue) {
  const confirmed = await confirm({
    title: t("newsletters.sendTitle"),
    message: t("newsletters.sendMessage", {
      subject: issue.subject,
      name: props.newsletter.name,
      subscribers: subscribers.value,
    }),
    action: t("newsletters.send"),
  });
  if (!confirmed) return;
  await run(async () => {
    const { revision } = issue;
    await result(
      api.POST("/api/newsletter-issues/{id}/send", {
        ...at(issue),
        body: { revision },
      }),
    );
    await load();
  }, "newsletters.sending");
}
async function remove(issue: Issue) {
  const confirmed = await confirm({
    title: t("newsletters.deleteTitle"),
    message: t("newsletters.deleteMessage", { subject: issue.subject }),
    action: t("common.delete"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(api.DELETE("/api/newsletter-issues/{id}", at(issue)));
    await load(1);
  }, "common.deleted");
}
</script>

<template>
  <section
    class="stack"
    :aria-label="$t('newsletters.issues') + ': ' + newsletter.name"
  >
    <h4>{{ $t("newsletters.issues") }}</h4>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <div v-if="canSend">
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('newsletters.newIssue')"
        @click="open = 'new'"
      />
    </div>
    <p v-if="list && !list.issues.length" class="muted">
      {{ $t("newsletters.noIssues") }}
    </p>
    <article
      v-for="issue in list?.issues"
      :key="issue.id"
      class="issue"
      :aria-label="issue.subject"
    >
      <strong>{{ issue.subject }}</strong>
      <div class="muted">
        {{
          $t("newsletters.states." + issue.state, {
            date: dateTime(issue.sentAt ?? issue.updatedAt),
          })
        }}
        <template v-if="issue.sentAt">
          ·
          {{
            $t(
              "newsletters.recipients",
              { count: issue.recipients },
              issue.recipients,
            )
          }}
        </template>
      </div>
      <div class="actions">
        <q-btn
          flat
          no-caps
          color="primary"
          :label="
            $t(issue.state === 'DRAFT' ? 'common.edit' : 'newsletters.show')
          "
          :disable="busy"
          @click="show(issue)"
        />
        <template v-if="canSend">
          <q-btn
            flat
            no-caps
            color="primary"
            :label="$t('newsletters.test')"
            :disable="busy"
            @click="test(issue)"
          />
          <q-btn
            v-if="issue.state === 'DRAFT'"
            flat
            no-caps
            color="primary"
            :label="$t('newsletters.send')"
            :disable="busy"
            @click="send(issue)"
          />
        </template>
        <q-btn
          v-if="!session.readOnly && issue.state !== 'SENDING'"
          flat
          no-caps
          color="negative"
          :label="$t('common.delete')"
          :disable="busy"
          @click="remove(issue)"
        />
      </div>
    </article>
    <PageButtons
      v-if="list"
      :page="page"
      :has-more="list.hasMore"
      :busy="busy"
      @page="(target) => run(() => load(target))"
    />
    <IssueDialog
      v-if="open"
      :newsletter="newsletter"
      :issue="open === 'new' ? undefined : open"
      @saved="saved"
      @close="open = undefined"
    />
  </section>
</template>

<style scoped>
.issue {
  border-top: 1px solid var(--line);
  padding-top: var(--space-3);
}
</style>

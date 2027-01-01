<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import Feedback from "../../components/Feedback.vue";
import NewsletterDialog from "../../components/newsletters/NewsletterDialog.vue";
import NewsletterIssues from "../../components/newsletters/NewsletterIssues.vue";
import RemoveAddressDialog from "../../components/newsletters/RemoveAddressDialog.vue";
import { useConfirm } from "../../confirm";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Newsletter, NewsletterList } from "../../types";

const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error, notice } = useTask();
const list = ref<NewsletterList>();
/** The newsletter in the dialog; "new" for another one. */
const open = ref<Newsletter | "new">();
const removing = ref<Newsletter>();
const shownIssues = ref("");
const hasPublic = computed(() =>
  list.value?.newsletters.some(
    ({ isPublic, archivedAt }) => isPublic && !archivedAt,
  ),
);

async function load() {
  list.value = await result(api.GET("/api/newsletters"));
}
void run(load);
function saved() {
  open.value = undefined;
  return run(load, "common.saved");
}
function removed() {
  removing.value = undefined;
  return run(load, "newsletters.removed");
}
async function setArchived(newsletter: Newsletter, archived: boolean) {
  const { id, name, revision } = newsletter;
  const confirmed =
    !archived ||
    (await confirm({
      title: t("newsletters.endTitle"),
      message: t("newsletters.endMessage", { name }),
      action: t("newsletters.end"),
      danger: true,
    }));
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.PATCH("/api/newsletters/{id}/archive", {
        params: { path: { id } },
        body: { archived, revision },
      }),
    );
    await load();
  }, "common.saved");
}
</script>

<template>
  <p class="muted">{{ $t("newsletters.summary") }}</p>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <div class="actions">
    <q-btn
      v-if="list && !session.readOnly"
      no-caps
      color="primary"
      :label="$t('newsletters.new')"
      @click="open = 'new'"
    />
    <router-link v-if="hasPublic" to="/oeffentlich/newsletter">{{
      $t("newsletters.publicPage")
    }}</router-link>
  </div>
  <p v-if="list && !list.newsletters.length" class="muted">
    {{ $t("newsletters.empty") }}
  </p>
  <article
    v-for="newsletter in list?.newsletters"
    :key="newsletter.id"
    class="panel stack"
    :aria-label="newsletter.name"
  >
    <div class="toolbar">
      <h3>{{ newsletter.name }}</h3>
      <span v-if="newsletter.archivedAt" class="muted">{{
        $t("newsletters.ended")
      }}</span>
    </div>
    <p v-if="newsletter.description">{{ newsletter.description }}</p>
    <div class="muted">
      {{ newsletter.group?.name ?? $t("newsletters.parish") }} ·
      {{ $t("newsletters.subscribers", newsletter.subscribers) }}
      <template v-if="newsletter.isPublic">
        · {{ $t("newsletters.isPublic") }}</template
      >
    </div>
    <div class="actions">
      <q-btn
        flat
        no-caps
        color="primary"
        :label="$t('newsletters.issues')"
        :aria-expanded="shownIssues === newsletter.id"
        @click="
          shownIssues = shownIssues === newsletter.id ? '' : newsletter.id
        "
      />
      <template v-if="!session.readOnly">
        <q-btn
          flat
          no-caps
          color="primary"
          :label="$t('common.edit')"
          :aria-label="$t('newsletters.editLabel', { name: newsletter.name })"
          @click="open = newsletter"
        />
        <q-btn
          flat
          no-caps
          color="primary"
          :label="$t('newsletters.removeAddress')"
          @click="removing = newsletter"
        />
        <q-btn
          flat
          no-caps
          color="primary"
          :label="
            $t(newsletter.archivedAt ? 'newsletters.resume' : 'newsletters.end')
          "
          :disable="busy"
          @click="setArchived(newsletter, !newsletter.archivedAt)"
        />
      </template>
    </div>
    <NewsletterIssues
      v-if="shownIssues === newsletter.id"
      :newsletter="newsletter"
    />
  </article>
  <NewsletterDialog
    v-if="open && list"
    :newsletter="open === 'new' ? undefined : open"
    :options="list"
    @saved="saved"
    @close="open = undefined"
  />
  <RemoveAddressDialog
    v-if="removing"
    :newsletter="removing"
    @removed="removed"
    @close="removing = undefined"
  />
</template>

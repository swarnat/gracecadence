<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import RichTextView from "../components/rich-text/RichTextView.vue";
import WikiPageDialog from "../components/wiki/WikiPageDialog.vue";
import WikiVersions from "../components/wiki/WikiVersions.vue";
import { useConfirm } from "../confirm";
import { dateTime } from "../date";
import { useLatest } from "../latest";
import { useSession } from "../session";
import { useTask } from "../task";
import type { WikiArea, WikiPage } from "../types";

/** One page of the wiki. */
const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error, notice } = useTask();
const page = ref<WikiPage>();
const categories = ref<WikiArea["categories"]>();
const versions = ref(false);
const latest = useLatest((signal, id: string) =>
  result(api.GET("/api/wiki/pages/{id}", { params: { path: { id } }, signal })),
);
async function load() {
  page.value = await latest.run(String(route.params.id));
}
watch(
  () => route.params.id,
  (id) => {
    versions.value = false;
    if (id) void run(load);
  },
  { immediate: true },
);

const edit = () =>
  run(async () => {
    const areas = await result(api.GET("/api/wiki/areas"));
    // Somebody may have changed the page since it was opened.
    await load();
    categories.value =
      areas.find(({ id }) => id === page.value?.area.id)?.categories ?? [];
  });
function changed(message: string) {
  categories.value = undefined;
  return run(load, message);
}
async function remove({ id, title, area }: WikiPage) {
  const confirmed = await confirm({
    title: t("wiki.confirmDelete"),
    message: t("wiki.deleteConsequence", { title }),
    action: t("common.delete"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.DELETE("/api/wiki/pages/{id}", { params: { path: { id } } }),
    );
    await router.push({ path: "/wiki", query: { bereich: area.id } });
  });
}
</script>

<template>
  <PageHeading :title="page?.title ?? $t('wiki.title')" detail>
    <template #breadcrumb>
      <RouterLink to="/wiki">{{ $t("wiki.title") }}</RouterLink>
      <template v-if="page">
        /
        <RouterLink :to="{ path: '/wiki', query: { bereich: page.area.id } }">{{
          page.area.name
        }}</RouterLink>
      </template>
    </template>
    <template v-if="page?.canEdit">
      <q-btn
        flat
        no-caps
        :label="$t(versions ? 'wiki.hideVersions' : 'wiki.showVersions')"
        :aria-expanded="versions"
        @click="versions = !versions"
      />
      <template v-if="!session.readOnly">
        <q-btn
          flat
          no-caps
          color="negative"
          :label="$t('common.delete')"
          :disable="busy"
          @click="remove(page)"
        />
        <q-btn
          color="primary"
          no-caps
          :label="$t('common.edit')"
          :disable="busy"
          @click="edit"
        />
      </template>
    </template>
  </PageHeading>
  <div class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <article v-if="page" class="panel stack" :aria-label="page.title">
      <RichTextView :text="page.text" />
      <p class="small muted">
        <template v-if="page.category">{{ page.category.name }} · </template
        >{{
          $t(page.author ? "wiki.editedBy" : "wiki.edited", {
            number: page.revision,
            at: dateTime(page.editedAt),
            author: page.author,
          })
        }}
      </p>
    </article>
    <WikiVersions
      v-if="page && versions"
      :key="page.id + page.revision"
      :page="page"
      @restored="changed('wiki.restored')"
      @cleared="
        versions = false;
        changed('wiki.historyDeleted');
      "
    />
  </div>
  <WikiPageDialog
    v-if="page && categories"
    :area="page.area"
    :categories="categories"
    :page="page"
    @saved="changed('common.saved')"
    @close="categories = undefined"
  />
</template>

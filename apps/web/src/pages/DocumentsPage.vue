<script setup lang="ts">
import { documentPermissions } from "@gemeinde/contracts/access";
import { computed, nextTick, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import { formatDay } from "../date";
import { selectAll } from "../dom";
import { useSession } from "../session";
import { useTask } from "../task";
import DocumentDialog from "../components/DocumentDialog.vue";
import DocumentLinks from "../components/DocumentLinks.vue";
import DocumentSeriesDialog from "../components/DocumentSeriesDialog.vue";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import type { DocumentItem, DocumentSeries } from "../types";
const session = useSession();
const { t } = useI18n();
const confirm = useConfirm();
const permitted = computed(() => session.canAny(documentPermissions));
const writable = computed(() => permitted.value && !session.readOnly);
const { run, error, busy, notice } = useTask();
const series = ref<DocumentSeries[]>([]);
const documents = ref<DocumentItem[]>([]);
const selection = ref("");
const selected = computed(() =>
  series.value.find((entry) => entry.id === selection.value),
);
const latest = computed(() =>
  documents.value.find((entry) => entry.publishedAt),
);
const latestBase = computed(() =>
  selected.value
    ? `/api/public/document-series/${selected.value.slug}/latest`
    : "",
);
const showSeries = ref(false);
const renaming = ref<DocumentSeries>();
const showDocument = ref(false);
const editing = ref<DocumentItem>();
const dialogOpen = computed(() => showSeries.value || showDocument.value);
const copyValue = ref("");

async function loadDocuments() {
  const seriesId = selection.value || undefined;
  documents.value = await result(
    api.GET("/api/documents", { params: { query: { seriesId } } }),
  );
}

if (permitted.value)
  void run(async () => {
    series.value = await result(api.GET("/api/document-series"));
    await loadDocuments();
  });

function chooseSeries() {
  documents.value = [];
  copyValue.value = "";
  // Load after v-model has stored the new selection.
  void nextTick(() => run(loadDocuments));
}

function startSeries(entry?: DocumentSeries) {
  renaming.value = entry;
  showSeries.value = true;
}

function seriesSaved(saved: DocumentSeries) {
  series.value = [
    ...series.value.filter((entry) => entry.id !== saved.id),
    saved,
  ].sort((a, b) => a.name.localeCompare(b.name, "de"));
  selection.value = saved.id;
  return run(loadDocuments, "common.saved");
}

function startDocument(entry?: DocumentItem) {
  editing.value = entry;
  showDocument.value = true;
}

async function changePublication(entry: DocumentItem) {
  const published = !!entry.publishedAt;
  const confirmed = await confirm({
    title: t(
      published ? "documents.confirmWithdraw" : "documents.confirmPublish",
    ),
    message: published
      ? t("documents.withdrawConsequence")
      : t("documents.publishConsequence", { title: entry.title }),
    action: t(published ? "documents.withdraw" : "documents.publish"),
    danger: published,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.PATCH("/api/documents/{id}/publication", {
        params: { path: { id: entry.id } },
        body: { published: !published },
      }),
    );
    await loadDocuments();
  }, "common.saved");
}

async function copy(path: string) {
  const link = new URL(path, window.location.origin).href;
  try {
    await navigator.clipboard.writeText(link);
    copyValue.value = "";
    notice.value = t("documents.copied");
  } catch {
    copyValue.value = link;
  }
}

function documentBase(entry: DocumentItem) {
  return entry.publishedAt
    ? `/api/public/documents/${entry.id}`
    : `/api/documents/${entry.id}/files`;
}
</script>

<template>
  <PageHeading :title="$t('documents.title')">
    <template v-if="writable" #default>
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('documents.addSeries')"
        :disable="busy"
        @click="startSeries()"
      />
      <q-btn
        unelevated
        no-caps
        color="primary"
        :label="$t('documents.upload')"
        :disable="busy"
        @click="startDocument()"
      />
    </template>
  </PageHeading>
  <p v-if="!permitted" class="error" role="alert">
    {{ $t("documents.forbidden") }}
  </p>
  <div v-else class="stack">
    <Feedback v-if="!dialogOpen" :error="error" :busy="busy" :notice="notice" />
    <label v-if="copyValue" class="field"
      >{{ $t("documents.copyLink") }}
      <input :value="copyValue" readonly @focus="selectAll" />
    </label>
    <label class="field series-select"
      >{{ $t("documents.collection") }}
      <select v-model="selection" :disabled="busy" @change="chooseSeries">
        <option value="">{{ $t("documents.singles") }}</option>
        <option v-for="entry in series" :key="entry.id" :value="entry.id">
          {{ entry.name }}
        </option>
      </select>
    </label>
    <section
      v-if="selected"
      aria-labelledby="latest-document"
      class="panel latest-panel"
    >
      <div class="stack">
        <div class="actions">
          <h2 id="latest-document">{{ $t("documents.latest") }}</h2>
          <q-btn
            v-if="writable"
            flat
            dense
            no-caps
            color="primary"
            :label="$t('documents.renameSeries')"
            :disable="busy"
            @click="startSeries(selected)"
          />
        </div>
        <div v-if="latest">
          <strong>{{ latest.title }}</strong>
          <span class="issue-date">{{ formatDay(latest.issueDate) }}</span>
        </div>
        <p v-else class="muted">{{ $t("documents.noLatest") }}</p>
        <p>{{ $t("documents.stableLinks") }}</p>
        <DocumentLinks
          :base="latestBase"
          :cover="!!latest?.hasCover"
          share
          @copy="copy"
        />
      </div>
      <img
        v-if="latest?.hasCover"
        :key="latest.id"
        :src="
          '/api/public/documents/' +
          latest.id +
          '/titelbild?v=' +
          encodeURIComponent(latest.publishedAt ?? '')
        "
        :alt="$t('documents.coverOf', { title: latest.title })"
      />
    </section>
    <section
      v-if="documents.length"
      class="stack"
      aria-labelledby="document-list"
    >
      <h2 id="document-list">
        {{ selected ? $t("documents.issues") : $t("documents.singles") }}
      </h2>
      <article v-for="entry in documents" :key="entry.id" class="panel stack">
        <div class="document-row">
          <div>
            <h3>{{ entry.title }}</h3>
            <span class="muted">{{ formatDay(entry.issueDate) }}</span>
          </div>
          <span class="pill" :class="{ REQUESTED: !entry.publishedAt }">{{
            entry.publishedAt
              ? $t("documents.published")
              : $t("documents.draft")
          }}</span>
        </div>
        <div class="document-row">
          <DocumentLinks
            v-if="entry.publishedAt || writable"
            :base="documentBase(entry)"
            :cover="entry.hasCover"
            :share="!!entry.publishedAt"
            @copy="copy"
          />
          <div v-if="writable" class="actions">
            <q-btn
              v-if="!entry.publishedAt"
              flat
              no-caps
              color="primary"
              :label="$t('common.edit')"
              :disable="busy"
              @click="startDocument(entry)"
            />
            <q-btn
              outline
              no-caps
              color="primary"
              :label="
                entry.publishedAt
                  ? $t('documents.withdraw')
                  : $t('documents.publish')
              "
              :disable="busy"
              @click="changePublication(entry)"
            />
          </div>
        </div>
      </article>
    </section>
    <p v-else-if="!busy" class="muted">
      {{ selected ? $t("documents.noIssues") : $t("documents.noSingles") }}
    </p>
  </div>

  <DocumentSeriesDialog
    v-model="showSeries"
    :series="renaming"
    @saved="seriesSaved"
  />
  <DocumentDialog
    v-model="showDocument"
    :series="selected"
    :document="editing"
    @saved="run(loadDocuments, 'common.saved')"
  />
</template>

<style scoped>
.series-select {
  width: min(100%, 26rem);
}
.latest-panel,
.document-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.latest-panel img {
  max-width: min(100%, 8rem);
  max-height: 11rem;
  object-fit: contain;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
}
.latest-panel h2,
.latest-panel p,
.document-row h3 {
  margin: 0;
}
.issue-date {
  margin-left: var(--space-2);
}
</style>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import { dateTime } from "../../date";
import { useLatest } from "../../latest";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { WikiPage, WikiVersion, WikiVersionList } from "../../types";
import Feedback from "../Feedback.vue";
import PageButtons from "../PageButtons.vue";
import RichTextView from "../rich-text/RichTextView.vue";
import { versionChanges } from "./version-changes";

/** All versions of a page, for whoever may edit it. */
const props = defineProps<{ page: WikiPage }>();
const emit = defineEmits<{ restored: []; cleared: [] }>();
const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error } = useTask();
const number = ref(1);
const list = ref<WikiVersionList>();
const shown = ref<WikiVersion>();
const changes = computed(() => shown.value && versionChanges(shown.value));

const path = { id: props.page.id };
const latest = useLatest((signal) =>
  result(
    api.GET("/api/wiki/pages/{id}/versions", {
      params: { path, query: { page: number.value } },
      signal,
    }),
  ),
);
async function load() {
  list.value = (await latest.run()) ?? list.value;
}
function turn(next: number) {
  number.value = next;
  return run(load);
}
const show = (version: number) =>
  run(async () => {
    shown.value = await result(
      api.GET("/api/wiki/pages/{id}/versions/{number}", {
        params: { path: { ...path, number: version } },
      }),
    );
  });
const restore = (version: number) =>
  run(async () => {
    await result(
      api.POST("/api/wiki/pages/{id}/restore", {
        params: { path },
        body: { revision: props.page.revision, number: version },
      }),
    );
    emit("restored");
  });
async function clear() {
  const confirmed = await confirm({
    title: t("wiki.confirmDeleteHistory"),
    message: t("wiki.deleteHistoryConsequence"),
    action: t("common.delete"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.DELETE("/api/wiki/pages/{id}/versions", { params: { path } }),
    );
    emit("cleared");
  });
}
void run(load);
</script>

<template>
  <section class="panel stack" :aria-label="$t('wiki.versions')">
    <div class="toolbar">
      <h2>{{ $t("wiki.versions") }}</h2>
      <q-btn
        v-if="!session.readOnly && page.revision > 1"
        flat
        no-caps
        color="negative"
        :label="$t('wiki.deleteHistory')"
        :disable="busy"
        @click="clear"
      />
    </div>
    <Feedback :error="error" :busy="busy" />
    <ul class="versions">
      <li v-for="version in list?.versions" :key="version.number">
        <div class="toolbar">
          <span>
            <strong>{{ version.title }}</strong><br />
            <span class="small muted">
              {{
                $t(version.author ? "wiki.editedBy" : "wiki.edited", {
                  number: version.number,
                  at: dateTime(version.createdAt),
                  author: version.author,
                })
              }}<template v-if="version.restoredFrom">
                ·
                {{
                  $t("wiki.restoredFrom", { number: version.restoredFrom })
                }}</template
              ><template v-if="version.number === page.revision">
                · {{ $t("wiki.current") }}</template
              >
            </span>
          </span>
          <q-btn
            flat
            no-caps
            :label="$t('wiki.show')"
            :aria-label="$t('wiki.showNumber', { number: version.number })"
            :disable="busy"
            @click="show(version.number)"
          />
        </div>
        <div
          v-if="shown?.number === version.number"
          class="stack version"
          role="region"
          :aria-label="$t('wiki.showNumber', { number: version.number })"
        >
          <h3>{{ $t("wiki.changes") }}</h3>
          <p v-if="!changes" class="muted">{{ $t("wiki.firstVersion") }}</p>
          <p v-else-if="changes.every(({ kind }) => !kind)" class="muted">
            {{ $t("wiki.sameWords") }}
          </p>
          <p v-else class="changes">
            <component
              :is="part.kind ?? 'span'"
              v-for="(part, index) in changes"
              :key="index"
              >{{ part.value }}</component
            >
          </p>
          <h3>{{ shown.title }}</h3>
          <RichTextView :text="shown.text" />
          <div v-if="!session.readOnly && version.number !== page.revision">
            <q-btn
              outline
              no-caps
              color="primary"
              :label="$t('wiki.restore')"
              :disable="busy"
              @click="restore(version.number)"
            />
          </div>
        </div>
      </li>
    </ul>
    <PageButtons
      v-if="list"
      :page="number"
      :has-more="list.hasMore"
      :busy="busy"
      @page="turn"
    />
  </section>
</template>

<style scoped>
.versions {
  display: grid;
  gap: var(--space-3);
  list-style: none;
  margin: 0;
  padding: 0;
}
.version {
  border-left: 3px solid var(--line);
  margin-top: var(--space-2);
  padding-left: var(--space-3);
}
.changes {
  overflow-wrap: anywhere;
  white-space: pre-line;
}
</style>

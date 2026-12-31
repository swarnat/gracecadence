<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute, useRouter } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PageButtons from "../components/PageButtons.vue";
import PageHeading from "../components/PageHeading.vue";
import WikiAreaDialog from "../components/wiki/WikiAreaDialog.vue";
import WikiPageDialog from "../components/wiki/WikiPageDialog.vue";
import { useConfirm } from "../confirm";
import { useLatest } from "../latest";
import { useSession } from "../session";
import { useTask } from "../task";
import type { WikiArea, WikiPageList } from "../types";

/** The areas of the wiki, the pages of one area or the matches of a search. */
const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error, notice } = useTask();
const areas = ref<WikiArea[]>();
const list = ref<WikiPageList>();
const page = ref(1);
const editing = ref<"new" | "area" | "page">();

const text = (value: unknown) => (typeof value === "string" ? value : "");
const areaId = computed(() => text(route.query.bereich));
const term = computed(() => text(route.query.suche));
const typed = ref(term.value);
const area = computed(() => areas.value?.find(({ id }) => id === areaId.value));

type Entry = WikiPageList["pages"][number];
/** Matches keep their order; the pages of an area stand by category. */
const sections = computed(() => {
  const found = new Map<string, { name: string; pages: Entry[] }>();
  for (const entry of list.value?.pages ?? []) {
    const { category } = term.value ? { category: null } : entry;
    const key = category?.id ?? "";
    const section = found.get(key) ?? {
      name: category?.name ?? "",
      pages: [],
    };
    section.pages.push(entry);
    found.set(key, section);
  }
  return [...found].map(([key, section]) => ({ key, ...section }));
});

const pages = (signal: AbortSignal) =>
  result(
    api.GET("/api/wiki/pages", {
      params: {
        query: {
          areaId: areaId.value || undefined,
          search: term.value || undefined,
          page: page.value,
        },
      },
      signal,
    }),
  );
const latest = useLatest(async (signal) => {
  const filtered = !!(areaId.value || term.value);
  const [known, found] = await Promise.all([
    result(api.GET("/api/wiki/areas", { signal })),
    filtered ? pages(signal) : undefined,
  ]);
  return { known, found };
});
async function load() {
  const loaded = await latest.run();
  if (!loaded) return;
  areas.value = loaded.known;
  list.value = loaded.found;
}
function show(next: number) {
  page.value = next;
  return run(load);
}
watch([areaId, term], () => {
  typed.value = term.value;
  void show(1);
});
void run(load);

const open = (bereich?: string, suche?: string) =>
  router.push({
    path: "/wiki",
    query: { bereich: bereich || undefined, suche: suche || undefined },
  });
async function areaSaved(id: string) {
  const isNew = editing.value === "new";
  editing.value = undefined;
  if (isNew) await open(id);
  else await run(load, "common.saved");
}
async function removeArea({ id, name }: WikiArea) {
  const confirmed = await confirm({
    title: t("wiki.confirmDeleteArea"),
    message: t("wiki.deleteAreaConsequence", { name }),
    action: t("common.delete"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.DELETE("/api/wiki/areas/{id}", { params: { path: { id } } }),
    );
    await open();
  }, "wiki.areaDeleted");
}
</script>

<template>
  <PageHeading
    :title="area?.name ?? $t('wiki.title')"
    :summary="area ? undefined : $t('wiki.summary')"
  >
    <template v-if="area" #breadcrumb>
      <RouterLink to="/wiki">{{ $t("wiki.allAreas") }}</RouterLink>
    </template>
    <q-btn
      v-if="!area && !session.readOnly && session.has('wiki.edit')"
      color="primary"
      no-caps
      :label="$t('wiki.newArea')"
      @click="editing = 'new'"
    />
    <template v-if="area?.canEdit && !session.readOnly">
      <q-btn
        v-if="!area.pages"
        flat
        no-caps
        color="negative"
        :label="$t('wiki.deleteArea')"
        :disable="busy"
        @click="removeArea(area)"
      />
      <q-btn
        flat
        no-caps
        :label="$t('wiki.editArea')"
        @click="editing = 'area'"
      />
      <q-btn
        color="primary"
        no-caps
        :label="$t('wiki.newPage')"
        @click="editing = 'page'"
      />
    </template>
  </PageHeading>
  <div class="stack">
    <form
      class="search"
      role="search"
      @submit.prevent="open(areaId, typed.trim())"
    >
      <input
        v-model="typed"
        type="search"
        maxlength="100"
        :aria-label="$t('wiki.search')"
        :placeholder="$t('wiki.search')"
      />
      <q-btn type="submit" outline no-caps :label="$t('common.search')" />
    </form>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <template v-if="list">
      <h2 v-if="term">{{ $t("wiki.searchResults", { term }) }}</h2>
      <p v-if="!list.pages.length && !busy" class="panel muted">
        {{ $t(term ? "wiki.noResults" : "wiki.empty") }}
      </p>
      <section
        v-for="section in sections"
        :key="section.key"
        class="panel stack"
      >
        <h2 v-if="section.name">{{ section.name }}</h2>
        <h2 v-else-if="!term && sections.length > 1">
          {{ $t("wiki.noCategory") }}
        </h2>
        <ul class="entries">
          <li v-for="entry in section.pages" :key="entry.id">
            <RouterLink :to="'/wiki/' + entry.id">{{ entry.title }}</RouterLink>
            <span v-if="term" class="small muted">
              · {{ entry.area.name }}</span
            >
            <p v-if="entry.excerpt" class="small muted">{{ entry.excerpt }}</p>
          </li>
        </ul>
      </section>
      <PageButtons
        :page="page"
        :has-more="list.hasMore"
        :busy="busy"
        @page="show"
      />
    </template>
    <template v-else-if="areas">
      <p v-if="!areas.length" class="panel muted">{{ $t("wiki.noAreas") }}</p>
      <section v-else :aria-label="$t('wiki.areas')" class="areas">
        <RouterLink
          v-for="entry in areas"
          :key="entry.id"
          class="panel area"
          :to="{ path: '/wiki', query: { bereich: entry.id } }"
        >
          <strong>{{ entry.name }}</strong>
          <span class="small muted"
            >{{ entry.group?.name ?? $t("wiki.forAll") }} ·
            {{ $t("wiki.pages", entry.pages) }}</span
          >
        </RouterLink>
      </section>
    </template>
  </div>
  <WikiAreaDialog
    v-if="editing === 'new' || (editing === 'area' && area)"
    :area="editing === 'area' ? area : undefined"
    @saved="areaSaved"
    @close="editing = undefined"
  />
  <WikiPageDialog
    v-if="editing === 'page' && area"
    :area="{ id: area.id, groupId: area.group?.id ?? null }"
    :categories="area.categories"
    @saved="(id) => router.push('/wiki/' + id)"
    @close="editing = undefined"
  />
</template>

<style scoped>
.search {
  display: grid;
  gap: var(--space-2);
  grid-template-columns: 1fr auto;
}
.entries {
  display: grid;
  gap: var(--space-3);
  list-style: none;
  margin: 0;
  padding: 0;
}
.areas {
  display: grid;
  gap: var(--space-3);
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
}
.area {
  color: inherit;
  display: grid;
  gap: var(--space-1);
  margin: 0;
  text-decoration: none;
}
</style>

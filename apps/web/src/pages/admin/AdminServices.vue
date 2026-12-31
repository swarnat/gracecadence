<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result } from "../../api";
import { useEntityForm } from "../../entity-form";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import SearchSelect from "../../components/SearchSelect.vue";
import { useLatest } from "../../latest";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Service, ServiceInput, WikiOption } from "../../types";
import { useAdminStore } from "./store";

const session = useSession();
const store = useAdminStore();
const { run, error, busy, notice } = useTask();
void run(() =>
  store
    .ensure("services", "groups", "service-categories")
    .then(() => undefined),
);

const form = useEntityForm<Service, ServiceInput>({
  empty: () => ({ name: "", categoryId: "", teamId: "", wikiPageId: null }),
  fromItem: (item) => ({
    name: item.name,
    teamId: item.teamId,
    categoryId: item.categoryId,
    wikiPageId: item.wikiPageId,
  }),
  create: (body) => result(api.POST("/api/services", { body })),
  update: (id, body) =>
    result(api.PATCH("/api/services/{id}", { params: { path: { id } }, body })),
  reload: () => store.reload("services"),
});
const draft = form.draft;
/** Pages that the whole chosen team can read. */
const pages = ref<WikiOption[]>([]);
const latestPages = useLatest((signal, groupId: string) =>
  result(
    api.GET("/api/wiki/options", { params: { query: { groupId } }, signal }),
  ),
);
watch(
  () => draft.value.teamId,
  (teamId) => {
    pages.value = [];
    if (teamId)
      void run(async () => {
        pages.value = (await latestPages.run(teamId)) ?? [];
      });
  },
);
const teamName = (id: string) =>
  store.groups.find((team) => team.id === id)?.name;
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <p v-if="!session.can('service.manage') && !session.readOnly" class="muted">
    {{ $t("admin.serviceRight") }}
  </p>
  <div v-for="item in store.services" :key="item.id" class="toolbar admin-row">
    <div>
      {{ item.name }} · {{ item.category.name }} ·
      {{ teamName(item.teamId) }}
    </div>
    <q-btn
      v-if="!session.readOnly"
      flat
      no-caps
      :label="$t('common.edit')"
      @click="form.edit(item)"
    />
  </div>
  <form
    v-if="!session.readOnly && store.teams.length && store.categories.length"
    class="stack"
    @submit.prevent="run(form.save, 'common.saved')"
  >
    <div class="fields">
      <label class="field"
        >{{ $t("common.name") }} <input v-model="draft.name" required
      /></label>
      <label class="field"
        >{{ $t("admin.category") }}
        <select v-model="draft.categoryId" required>
          <option value="">{{ $t("common.choose") }}</option>
          <option
            v-for="item in store.categories"
            :key="item.id"
            :value="item.id"
          >
            {{ item.name }}
          </option>
        </select></label
      >
      <label class="field"
        >{{ $t("admin.team") }}
        <select
          v-model="draft.teamId"
          required
          @change="draft.wikiPageId = null"
        >
          <option value="">{{ $t("common.choose") }}</option>
          <option v-for="item in store.teams" :key="item.id" :value="item.id">
            {{ item.name }}
          </option>
        </select></label
      >
      <SearchSelect
        v-if="pages.length || draft.wikiPageId"
        v-model="draft.wikiPageId"
        :label="$t('admin.wikiPage')"
        :choices="[{ id: null, name: $t('admin.noWikiPage') }, ...pages]"
      />
    </div>
    <FormActions
      :label="$t(form.id.value ? 'common.save' : 'common.add')"
      :busy="busy"
      :cancelable="!!form.id.value"
      @cancel="form.edit()"
    />
  </form>
</template>

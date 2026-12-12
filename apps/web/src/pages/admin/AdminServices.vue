<script setup lang="ts">
import { api, result } from "../../api";
import { useEntityForm } from "../../entity-form";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Service, ServiceInput } from "../../types";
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
  empty: () => ({ name: "", categoryId: "", teamId: "" }),
  fromItem: (item) => ({
    name: item.name,
    teamId: item.teamId,
    categoryId: item.categoryId,
  }),
  create: (body) => result(api.POST("/api/services", { body })),
  update: (id, body) =>
    result(api.PATCH("/api/services/{id}", { params: { path: { id } }, body })),
  reload: () => store.reload("services"),
});
const draft = form.draft;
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
        <select v-model="draft.teamId" required>
          <option value="">{{ $t("common.choose") }}</option>
          <option v-for="item in store.teams" :key="item.id" :value="item.id">
            {{ item.name }}
          </option>
        </select></label
      >
    </div>
    <FormActions
      :label="$t(form.id.value ? 'common.save' : 'common.add')"
      :busy="busy"
      :cancelable="!!form.id.value"
      @cancel="form.edit()"
    />
  </form>
</template>

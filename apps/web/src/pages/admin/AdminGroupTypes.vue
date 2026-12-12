<script setup lang="ts">
import { dto } from "@gemeinde/shared";
import { api, result } from "../../api";
import { useEntityForm } from "../../entity-form";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { GroupType, GroupTypeInput } from "../../types";
import { useAdminStore } from "./store";

const session = useSession();
const store = useAdminStore();
const { run, error, busy, notice } = useTask();
void run(() => store.ensure("groupTypes").then(() => undefined));

const withRoles = (draft: GroupTypeInput) => ({
  ...draft,
  roles: draft.roles.filter((role) => role.trim()),
});
const form = useEntityForm<GroupType, GroupTypeInput>({
  empty: () => ({ name: "", purpose: "TEAM", roles: [""] }),
  fromItem: (item) => ({
    name: item.name,
    purpose: item.purpose,
    roles: item.roles.map((role) => role.name),
  }),
  create: (draft) =>
    result(api.POST("/api/group-types", { body: withRoles(draft) })),
  update: (id, draft) =>
    result(
      api.PATCH("/api/group-types/{id}", {
        params: { path: { id } },
        body: withRoles(draft),
      }),
    ),
  reload: () => store.reload("groupTypes"),
});
const draft = form.draft;
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <div
    v-for="item in store.groupTypes"
    :key="item.id"
    class="toolbar admin-row"
  >
    <div>
      {{ item.name }} ·
      {{ item.roles.map((role) => role.name).join(", ") }}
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
    v-if="!session.readOnly"
    class="stack"
    @submit.prevent="run(form.save, 'common.saved')"
  >
    <div class="fields">
      <label class="field"
        >{{ $t("common.name") }} <input v-model="draft.name" required
      /></label>
      <label class="field"
        >{{ $t("group.purpose") }}
        <select v-model="draft.purpose">
          <option
            v-for="key in dto.groupPurpose.options"
            :key="key"
            :value="key"
          >
            {{ $t("group." + key) }}
          </option>
        </select></label
      >
    </div>
    <div class="fields">
      <label v-for="(_, index) in draft.roles" :key="index" class="field"
        >{{ $t("group.role") }} <input v-model="draft.roles[index]" required
      /></label>
    </div>
    <FormActions
      :label="$t(form.id.value ? 'common.save' : 'common.add')"
      :busy="busy"
      :cancelable="!!form.id.value"
      @cancel="form.edit()"
    >
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('group.addRole')"
        @click="draft.roles.push('')"
      />
    </FormActions>
  </form>
</template>

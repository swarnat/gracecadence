<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import { useEntityForm } from "../../entity-form";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { FactKind } from "../../types";

type Draft = Pick<FactKind, "name" | "unit">;
const session = useSession();
const { run, busy, error, notice } = useTask();
const kinds = ref<FactKind[]>([]);
const units: FactKind["unit"][] = ["COUNT", "EURO"];

async function load() {
  kinds.value = await result(api.GET("/api/fact-kinds"));
}
void run(load);

const update = (id: string, body: { name?: string; archived?: boolean }) =>
  result(api.PATCH("/api/fact-kinds/{id}", { params: { path: { id } }, body }));
const form = useEntityForm<FactKind, Draft>({
  empty: () => ({ name: "", unit: "COUNT" }),
  fromItem: ({ name, unit }) => ({ name, unit }),
  create: (body) => result(api.POST("/api/fact-kinds", { body })),
  update: (id, { name }) => update(id, { name }),
  reload: load,
});
const setArchived = (id: string, archived: boolean) =>
  run(async () => {
    await update(id, { archived });
    await load();
  }, "common.saved");
</script>

<template>
  <p class="muted">
    {{ $t("facts.hint") }}
    <RouterLink to="/verwaltung/veranstaltungstypen">{{
      $t("facts.toTypes")
    }}</RouterLink>
  </p>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <div v-for="kind in kinds" :key="kind.id" class="toolbar">
    <span
      >{{ kind.name }}
      <small class="muted">{{ $t("facts.units." + kind.unit) }}</small>
      <small v-if="kind.archivedAt" class="pill ARCHIVED">{{
        $t("common.archived")
      }}</small></span
    >
    <div v-if="!session.readOnly" class="actions">
      <q-btn flat no-caps :label="$t('common.edit')" @click="form.edit(kind)" />
      <q-btn
        flat
        no-caps
        :label="$t(kind.archivedAt ? 'common.restore' : 'common.archive')"
        @click="setArchived(kind.id, !kind.archivedAt)"
      />
    </div>
  </div>
  <form
    v-if="!session.readOnly"
    class="stack"
    @submit.prevent="run(form.save, 'common.saved')"
  >
    <div class="fields">
      <label class="field"
        >{{ $t("common.name") }}
        <input v-model="form.draft.value.name" required maxlength="150" />
      </label>
      <label class="field"
        >{{ $t("facts.unit") }}
        <select v-model="form.draft.value.unit" :disabled="!!form.id.value">
          <option v-for="unit in units" :key="unit" :value="unit">
            {{ $t("facts.units." + unit) }}
          </option>
        </select>
      </label>
    </div>
    <p class="hint">{{ $t("facts.unitFixed") }}</p>
    <FormActions
      :label="$t(form.id.value ? 'common.save' : 'common.add')"
      :busy="busy"
      :cancelable="!!form.id.value"
      outline
      @cancel="form.edit()"
    />
  </form>
</template>

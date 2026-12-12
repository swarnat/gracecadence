<script setup lang="ts">
import { useEntityForm } from "../entity-form";
import FormActions from "./FormActions.vue";

type Named = { id: string; name: string; archivedAt: string | null };
const props = defineProps<{
  title?: string;
  records: Named[];
  writable: boolean;
  busy: boolean;
  /** Creates a record, or renames it when an id is given. */
  save: (name: string, id?: string) => Promise<unknown>;
  archive: (id: string, archived: boolean) => Promise<unknown>;
}>();
const form = useEntityForm<Named, { name: string }>({
  empty: () => ({ name: "" }),
  fromItem: ({ name }) => ({ name }),
  create: ({ name }) => props.save(name),
  update: (id, { name }) => props.save(name, id),
});
</script>

<template>
  <section :class="title ? 'panel stack' : 'stack'">
    <h2 v-if="title">{{ title }}</h2>
    <p v-if="!records.length" class="muted">{{ $t("common.empty") }}</p>
    <div v-for="item in records" :key="item.id" class="toolbar">
      <span
        >{{ item.name }}
        <small v-if="item.archivedAt" class="pill ARCHIVED">{{
          $t("common.archived")
        }}</small></span
      >
      <div v-if="writable" class="actions">
        <q-btn
          flat
          no-caps
          :label="$t('common.edit')"
          @click="form.edit(item)"
        />
        <q-btn
          flat
          no-caps
          :label="$t(item.archivedAt ? 'common.restore' : 'common.archive')"
          @click="archive(item.id, !item.archivedAt)"
        />
      </div>
    </div>
    <form v-if="writable" class="stack" @submit.prevent="form.save">
      <label class="field"
        >{{ $t("common.name") }}
        <input v-model="form.draft.value.name" required maxlength="150"
      /></label>
      <FormActions
        :label="$t(form.id.value ? 'common.save' : 'common.add')"
        :busy="busy"
        :cancelable="!!form.id.value"
        outline
        @cancel="form.edit()"
      />
    </form>
  </section>
</template>

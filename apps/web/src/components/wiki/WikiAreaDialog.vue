<script setup lang="ts">
import { reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { WikiArea } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import IconButton from "../IconButton.vue";
import SearchSelect from "../SearchSelect.vue";

/** Opens a new area or changes the name and the categories of one. */
const props = defineProps<{ area?: WikiArea }>();
const emit = defineEmits<{ saved: [id: string]; close: [] }>();
const { t } = useI18n();
const session = useSession();
const { run, busy, error } = useTask();
type Choice = { id: string | null; name: string };
const readers = ref<Choice[]>([]);
const groupId = ref<string | null>(null);
/** The key keeps the fields apart while categories have no id yet. */
let lastKey = 0;
const row = (category: { id?: string; name: string }) => ({
  ...category,
  key: ++lastKey,
});
const draft = reactive({
  name: props.area?.name ?? "",
  categories: (props.area?.categories ?? []).map(row),
});

if (!props.area)
  void run(async () => {
    const groups = await result(api.GET("/api/wiki/groups"));
    readers.value = [
      ...(session.can("wiki.edit")
        ? [{ id: null, name: t("wiki.everybody") }]
        : []),
      ...groups,
    ];
    groupId.value = readers.value[0]?.id ?? null;
  });

const save = () =>
  run(async () => {
    const body = {
      name: draft.name,
      categories: draft.categories.map(({ id, name }) => ({ id, name })),
    };
    if (props.area) {
      const { id, revision } = props.area;
      await result(
        api.PATCH("/api/wiki/areas/{id}", {
          params: { path: { id } },
          body: { ...body, revision },
        }),
      );
      emit("saved", id);
      return;
    }
    const { id } = await result(
      api.POST("/api/wiki/areas", {
        body: { ...body, groupId: groupId.value },
      }),
    );
    emit("saved", id);
  });
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(area ? "wiki.editArea" : "wiki.newArea") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("wiki.areaName") }}
          <input v-model="draft.name" maxlength="150" required
        /></label>
        <div v-if="!area && readers.length">
          <SearchSelect
            v-model="groupId"
            :label="$t('wiki.readers')"
            :choices="readers"
          />
          <small class="muted">{{ $t("wiki.readersHint") }}</small>
        </div>
        <fieldset class="categories">
          <legend>{{ $t("wiki.categories") }}</legend>
          <div
            v-for="(category, index) in draft.categories"
            :key="category.key"
            class="category"
          >
            <input
              v-model="category.name"
              :aria-label="$t('wiki.categoryName', { number: index + 1 })"
              maxlength="150"
              required
            />
            <IconButton
              icon="remove"
              :label="$t('wiki.removeCategory', { number: index + 1 })"
              @click="draft.categories.splice(index, 1)"
            />
          </div>
          <div>
            <q-btn
              flat
              no-caps
              color="primary"
              :label="$t('wiki.addCategory')"
              @click="draft.categories.push(row({ name: '' }))"
            />
          </div>
          <small class="muted">{{ $t("wiki.categoriesHint") }}</small>
        </fieldset>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          :disabled="!area && !readers.length"
          cancelable
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

<style scoped>
.categories {
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-3);
}
.category {
  align-items: center;
  display: grid;
  gap: var(--space-2);
  grid-template-columns: 1fr auto;
}
</style>

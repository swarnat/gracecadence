<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { Newsletter, NewsletterList } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import SearchSelect from "../SearchSelect.vue";

/** Adds a newsletter or changes one. */
const props = defineProps<{
  newsletter?: Newsletter;
  /** What the person may be responsible with. */
  options: Pick<NewsletterList, "groups" | "parish">;
}>();
const emit = defineEmits<{ saved: []; close: [] }>();
const { t } = useI18n();
const { run, busy, error } = useTask();
const groups = computed(() => {
  const { groups: open, parish } = props.options;
  const present = props.newsletter?.group;
  return [
    ...(parish ? [{ id: null, name: t("newsletters.parish") }] : []),
    // An ended group stays chosen.
    ...(present && !open.some(({ id }) => id === present.id) ? [present] : []),
    ...open,
  ];
});
const draft = ref({
  name: props.newsletter?.name ?? "",
  description: props.newsletter?.description ?? "",
  groupId: props.newsletter
    ? props.newsletter.groupId
    : (groups.value[0]?.id ?? null),
  isPublic: props.newsletter?.isPublic ?? false,
});
const save = () =>
  run(async () => {
    const known = props.newsletter;
    if (known)
      await result(
        api.PATCH("/api/newsletters/{id}", {
          params: { path: { id: known.id } },
          body: { ...draft.value, revision: known.revision },
        }),
      );
    else await result(api.POST("/api/newsletters", { body: draft.value }));
    emit("saved");
  });
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(newsletter ? "newsletters.edit" : "newsletters.new") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("newsletters.name") }}
          <input v-model="draft.name" maxlength="150" required
        /></label>
        <label class="field"
          >{{ $t("newsletters.description") }}
          <textarea v-model="draft.description" rows="3" maxlength="1000" />
        </label>
        <SearchSelect
          v-model="draft.groupId"
          :label="$t('newsletters.group')"
          :choices="groups"
        />
        <p class="small muted">{{ $t("newsletters.groupHint") }}</p>
        <label class="check">
          <input v-model="draft.isPublic" type="checkbox" />
          {{ $t("newsletters.isPublic") }}
        </label>
        <p class="small muted">{{ $t("newsletters.publicHint") }}</p>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

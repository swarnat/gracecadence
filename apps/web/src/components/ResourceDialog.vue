<script setup lang="ts">
import SearchSelect from "./SearchSelect.vue";
import { resourceInput, resourceKind } from "@gemeinde/contracts/resources";
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import FormDialog from "./FormDialog.vue";
import type { ResourceInput, ResourceOptions } from "../types";

/** Resource being created or edited; undefined closes the dialog. */
const editing = defineModel<ResourceInput & { id?: string }>();
const props = defineProps<{ options: ResourceOptions }>();
const emit = defineEmits<{ saved: [] }>();
const { run, busy, error } = useTask();
const { t } = useI18n();
const confirm = useConfirm();
const groups = computed(() =>
  props.options.groups.filter(
    (item) => !item.campusId || item.campusId === editing.value?.campusId,
  ),
);
const venues = computed(() =>
  props.options.venues.filter(
    (item) => item.campusId === editing.value?.campusId,
  ),
);

function changeCampus() {
  if (!editing.value) return;
  editing.value.venueId = null;
  editing.value.approvalGroupId = null;
}
function save() {
  return run(async () => {
    if (!editing.value) return;
    const { id, ...draft } = editing.value;
    const body = resourceInput.parse({
      ...draft,
      approvalGroupId: draft.mode === "APPROVAL" ? draft.approvalGroupId : null,
      venueId: draft.kind === "ROOM" ? draft.venueId : null,
    });
    if (id)
      await result(
        api.PATCH("/api/resources/{id}", { params: { path: { id } }, body }),
      );
    else await result(api.POST("/api/resources", { body }));
    editing.value = undefined;
    emit("saved");
  }, "common.saved");
}
async function archive(id: string) {
  const confirmed = await confirm({
    title: t("resources.archiveTitle"),
    message: t("resources.archiveMessage", { name: editing.value?.name }),
    action: t("common.archive"),
    danger: true,
  });
  if (!confirmed) return;
  return run(async () => {
    await result(
      api.PATCH("/api/resources/{id}/archive", { params: { path: { id } } }),
    );
    editing.value = undefined;
    emit("saved");
  }, "common.saved");
}
</script>

<template>
  <FormDialog
    :busy="busy"
    :model-value="!!editing"
    @update:model-value="editing = undefined"
    ><q-card v-if="editing" class="dialog-panel stack">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(editing.id ? "common.edit" : "resources.add") }}</h2>
        <Feedback :busy="busy" :error="error" />
        <label class="field"
          >{{ $t("common.name")
          }}<input v-model="editing.name" maxlength="150" required
        /></label>
        <label class="field"
          >{{ $t("resources.campus")
          }}<select v-model="editing.campusId" required @change="changeCampus">
            <option
              v-for="entry in options.campuses"
              :key="entry.id"
              :value="entry.id"
            >
              {{ entry.name }}
            </option>
          </select></label
        >
        <label class="field"
          >{{ $t("resources.kind")
          }}<select v-model="editing.kind">
            <option
              v-for="entry in resourceKind.options"
              :key="entry"
              :value="entry"
            >
              {{ $t("resources." + entry) }}
            </option>
          </select></label
        >
        <label class="field"
          >{{ $t("resources.mode")
          }}<select v-model="editing.mode">
            <option value="DIRECT">{{ $t("resources.DIRECT") }}</option>
            <option value="APPROVAL">{{ $t("resources.APPROVAL") }}</option>
          </select></label
        >
        <SearchSelect
          v-if="editing.mode === 'APPROVAL'"
          v-model="editing.approvalGroupId"
          :label="$t('resources.approvalGroup')"
          :choices="groups"
          required
        />
        <label v-if="editing.kind === 'ROOM'" class="field"
          >{{ $t("resources.venue")
          }}<select v-model="editing.venueId">
            <option :value="null">—</option>
            <option v-for="entry in venues" :key="entry.id" :value="entry.id">
              {{ entry.name }}
            </option>
          </select></label
        >
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="editing = undefined"
        >
          <q-btn
            v-if="editing.id"
            flat
            no-caps
            :label="$t('common.archive')"
            @click="archive(editing.id)"
          />
        </FormActions>
      </form> </q-card
  ></FormDialog>
</template>

<script setup lang="ts">
import { groupState } from "@gemeinde/contracts/groups";
import { computed, ref } from "vue";
import { api, result } from "../../api";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import type { Group, GroupInput, GroupType, NamedRecord } from "../../types";

const props = defineProps<{
  groups: Group[];
  types: GroupType[];
  /** Types the actor may choose for the group. */
  availableTypes: GroupType[];
  campuses: NamedRecord[];
  error: string;
  busy: boolean;
  run: (callback: () => Promise<void>, message?: string) => Promise<void>;
}>();
const emit = defineEmits<{ saved: [id: string] }>();
const open = defineModel<boolean>("open", { default: false });
const editId = ref("");
const form = ref<GroupInput>({
  name: "",
  typeId: "",
  state: "ACTIVE",
  campusId: null,
  parentId: null,
});
const parents = computed(() =>
  props.groups.filter((item) => item.id !== editId.value),
);

function edit(item?: Group) {
  editId.value = item?.id ?? "";
  form.value = item
    ? {
        name: item.name,
        typeId: item.typeId,
        state: item.state,
        campusId: item.campusId,
        parentId: item.parentId,
      }
    : {
        name: "",
        typeId: props.types[0]?.id ?? props.groups[0]?.typeId ?? "",
        state: "ACTIVE",
        campusId: null,
        parentId: null,
      };
  open.value = true;
}
function save() {
  return props.run(async () => {
    const body = form.value;
    const item = editId.value
      ? await result(
          api.PATCH("/api/groups/{id}", {
            params: { path: { id: editId.value } },
            body,
          }),
        )
      : await result(api.POST("/api/groups", { body }));
    open.value = false;
    emit("saved", item.id);
  }, "common.saved");
}
defineExpose({ edit });
</script>

<template>
  <q-dialog v-model="open">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(editId ? "common.edit" : "group.new") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("common.name") }} <input v-model="form.name" required
        /></label>
        <div class="fields">
          <label class="field"
            >{{ $t("group.type") }}
            <select v-model="form.typeId" required>
              <option
                v-for="item in availableTypes"
                :key="item.id"
                :value="item.id"
              >
                {{ item.name }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("group.state") }}
            <select v-model="form.state">
              <option
                v-for="state in groupState.options"
                :key="state"
                :value="state"
              >
                {{ $t("state." + state) }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("person.campusId") }}
            <select v-model="form.campusId">
              <option :value="null">{{ $t("common.none") }}</option>
              <option v-for="item in campuses" :key="item.id" :value="item.id">
                {{ item.name }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("group.parent") }}
            <select v-model="form.parentId">
              <option :value="null">{{ $t("common.none") }}</option>
              <option v-for="item in parents" :key="item.id" :value="item.id">
                {{ item.name }}
              </option>
            </select></label
          >
        </div>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="open = false"
        />
      </form>
    </q-card>
  </q-dialog>
</template>

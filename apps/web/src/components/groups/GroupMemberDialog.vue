<script setup lang="ts">
import { memberState } from "@gemeinde/contracts/groups";
import { computed, ref } from "vue";
import { api, result } from "../../api";
import { berlinDay } from "../../date";
import { effectiveDay } from "../../membership-date";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import type { Group, Member, MemberInput, PersonLabel } from "../../types";

const props = defineProps<{
  group: Group;
  /** The day whose members the page lists, if it is not today. */
  shownOn?: string;
  error: string;
  busy: boolean;
  run: (callback: () => Promise<void>, message?: string) => Promise<void>;
}>();
const emit = defineEmits<{ saved: [] }>();
const open = defineModel<boolean>("open", { default: false });
const leaving = ref(false);
const fixedMember = ref(false);
const people = ref<PersonLabel[]>([]);
const form = ref<MemberInput>({
  personId: "",
  roleId: "",
  state: "ACTIVE",
  validFrom: berlinDay(),
  validTo: null,
});
const title = computed(() => {
  if (leaving.value) return "group.end";
  return fixedMember.value ? "group.change" : "group.addMember";
});

function keptEnd(item: Member | undefined, leave: boolean, from: string) {
  if (leave || !item?.validTo || item.validTo <= from) return null;
  return item.validTo;
}
/** Opens the dialog; `roleId` presets the role of a new member. */
function edit(item?: Member, leave = false, roleId?: string) {
  leaving.value = leave;
  fixedMember.value = !!item;
  const from = effectiveDay(berlinDay(), {
    validFrom: item?.validFrom,
    shownOn: props.shownOn,
  });
  form.value = {
    personId: item?.personId ?? "",
    roleId: item?.roleId ?? roleId ?? props.group.type.roles[0]?.id ?? "",
    state: leave ? "LEFT" : (item?.state ?? "ACTIVE"),
    validFrom: from,
    validTo: keptEnd(item, leave, from),
  };
  open.value = true;
  if (!item)
    void props.run(async () => {
      people.value = await result(api.GET("/api/people"));
    });
}
function save() {
  return props.run(async () => {
    await result(
      api.POST("/api/groups/{id}/members", {
        params: { path: { id: props.group.id } },
        body: { ...form.value, validTo: form.value.validTo || null },
      }),
    );
    open.value = false;
    emit("saved");
  }, "common.saved");
}
defineExpose({ edit });
</script>

<template>
  <q-dialog v-model="open">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(title) }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label v-if="!fixedMember" class="field"
          >{{ $t("access.person") }}
          <select v-model="form.personId" required>
            <option value="">{{ $t("common.choose") }}</option>
            <option v-for="item in people" :key="item.id" :value="item.id">
              {{ item.firstName }} {{ item.lastName }}
            </option>
          </select>
        </label>
        <div class="fields">
          <label v-if="!leaving" class="field"
            >{{ $t("group.role") }}
            <select v-model="form.roleId" required>
              <option
                v-for="role in group.type.roles"
                :key="role.id"
                :value="role.id"
              >
                {{ role.name }}
              </option>
            </select></label
          >
          <label v-if="!leaving" class="field"
            >{{ $t("group.state") }}
            <select v-model="form.state">
              <option
                v-for="state in memberState.options"
                :key="state"
                :value="state"
              >
                {{ $t("state." + state) }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("group.validFrom") }}
            <input v-model="form.validFrom" type="date" required
          /></label>
          <label v-if="!leaving" class="field"
            >{{ $t("group.validTo") }}
            <input v-model="form.validTo" type="date"
          /></label>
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

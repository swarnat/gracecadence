<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { permissions } from "@gemeinde/shared";
import { api, result } from "../../api";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import type { Bundle, Grant, GrantInput, Group } from "../../types";
import {
  grantScopes,
  levelOptions,
  permissionKeys,
  type TargetsOf,
} from "./access";

const props = defineProps<{
  groups: Group[];
  bundles: Bundle[];
  targets: TargetsOf;
  error: string;
  busy: boolean;
  run: (callback: () => Promise<void>, message?: string) => Promise<void>;
}>();
const emit = defineEmits<{ saved: [] }>();
const open = defineModel<boolean>("open", { default: false });
const empty = (): GrantInput => ({
  recipientId: "",
  roleId: null,
  bundleId: null,
  level: null,
  permission: null,
  scope: "GLOBAL",
  scopeId: null,
});
const grantId = ref("");
const grant = ref<GrantInput>(empty());
const single = ref(true);
const assignableScopes = computed(() =>
  grantScopes(grant.value, single.value, props.bundles),
);
const recipients = computed(() =>
  props.groups.filter(
    (group) => group.type.purpose === "USER" && group.state !== "ARCHIVED",
  ),
);
const roles = computed(
  () =>
    recipients.value.find((group) => group.id === grant.value.recipientId)?.type
      .roles ?? [],
);
const activeBundles = computed(() =>
  props.bundles.filter((row) => !row.archivedAt),
);
watch(assignableScopes, (choices) => {
  if (!choices.includes(grant.value.scope)) {
    grant.value.scope = choices[0] ?? "GLOBAL";
    grant.value.scopeId = null;
  }
});

function edit(item?: Grant) {
  grantId.value = item?.id ?? "";
  single.value = !item?.bundleId;
  grant.value = item ? { ...item } : empty();
  open.value = true;
}
function body(): GrantInput {
  const value = grant.value;
  return {
    ...value,
    bundleId: single.value ? null : value.bundleId,
    permission: single.value ? value.permission : null,
    level: single.value ? value.level : null,
    scopeId: value.scope === "GLOBAL" ? null : value.scopeId,
  };
}
function save() {
  return props.run(async () => {
    if (grantId.value)
      await result(
        api.PATCH("/api/access/grants/{id}", {
          params: { path: { id: grantId.value } },
          body: body(),
        }),
      );
    else await result(api.POST("/api/access/grants", { body: body() }));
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
        <h2>{{ $t(grantId ? "common.edit" : "access.newGrant") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <div class="fields">
          <label class="field"
            >{{ $t("access.recipient") }}
            <select
              v-model="grant.recipientId"
              required
              @change="grant.roleId = null"
            >
              <option value="">{{ $t("common.choose") }}</option>
              <option
                v-for="item in recipients"
                :key="item.id"
                :value="item.id"
              >
                {{ item.name }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("access.optionalRole") }}
            <select v-model="grant.roleId">
              <option :value="null">{{ $t("common.all") }}</option>
              <option v-for="role in roles" :key="role.id" :value="role.id">
                {{ role.name }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("access.kind") }}
            <select v-model="single">
              <option :value="true">{{ $t("access.single") }}</option>
              <option :value="false">{{ $t("access.bundle") }}</option>
            </select></label
          >
          <label v-if="single" class="field"
            >{{ $t("access.permission") }}
            <select v-model="grant.permission" required>
              <option :value="null">{{ $t("common.choose") }}</option>
              <option v-for="key in permissionKeys" :key="key" :value="key">
                {{ key }} · {{ permissions[key].description }}
              </option>
            </select></label
          >
          <label v-else class="field"
            >{{ $t("access.bundle") }}
            <select v-model="grant.bundleId" required>
              <option :value="null">{{ $t("common.choose") }}</option>
              <option
                v-for="item in activeBundles"
                :key="item.id"
                :value="item.id"
              >
                {{ item.name }}
              </option>
            </select></label
          >
          <label v-if="single" class="field"
            >{{ $t("access.level") }}
            <select v-model="grant.level">
              <option :value="null">{{ $t("access.default") }}</option>
              <option
                v-for="level in levelOptions"
                :key="level.value"
                :value="level.value"
              >
                {{ level.label }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("access.scope") }}
            <select v-model="grant.scope" @change="grant.scopeId = null">
              <option
                v-for="scope in assignableScopes"
                :key="scope"
                :value="scope"
              >
                {{ $t("access." + scope) }}
              </option>
            </select></label
          >
          <label v-if="grant.scope !== 'GLOBAL'" class="field"
            >{{ $t("access.target") }}
            <select v-model="grant.scopeId" required>
              <option :value="null">{{ $t("common.choose") }}</option>
              <option
                v-for="target in targets(grant.scope)"
                :key="target.id"
                :value="target.id"
              >
                {{ target.name }}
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

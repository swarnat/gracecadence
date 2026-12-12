<script setup lang="ts">
import { ref } from "vue";
import { permissions, type Permission } from "@gemeinde/shared";
import { api, result } from "../../api";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import type { Bundle, BundleInput } from "../../types";
import { levelOptions, permissionKeys } from "./access";

const props = defineProps<{
  error: string;
  busy: boolean;
  run: (callback: () => Promise<void>, message?: string) => Promise<void>;
}>();
const emit = defineEmits<{ saved: [] }>();
const open = defineModel<boolean>("open", { default: false });
const bundleId = ref("");
const bundle = ref<BundleInput>({ name: "", entries: [] });
const bundlePermission = ref<Permission>("group.read");

function edit(item?: Bundle) {
  bundleId.value = item?.id ?? "";
  bundle.value = item
    ? { name: item.name, entries: item.entries.map((entry) => ({ ...entry })) }
    : { name: "", entries: [] };
  open.value = true;
}
function addPermission() {
  if (
    !bundle.value.entries.some(
      (entry) => entry.permission === bundlePermission.value,
    )
  )
    bundle.value.entries.push({ permission: bundlePermission.value });
}
function save() {
  return props.run(async () => {
    const body = bundle.value;
    if (bundleId.value)
      await result(
        api.PATCH("/api/access/bundles/{id}", {
          params: { path: { id: bundleId.value } },
          body,
        }),
      );
    else await result(api.POST("/api/access/bundles", { body }));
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
        <h2>{{ $t(bundleId ? "common.edit" : "access.newBundle") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("common.name") }} <input v-model="bundle.name" required
        /></label>
        <label class="field"
          >{{ $t("access.permission") }}
          <select v-model="bundlePermission">
            <option v-for="key in permissionKeys" :key="key" :value="key">
              {{ key }} · {{ permissions[key].description }}
            </option>
          </select></label
        >
        <div>
          <q-btn
            outline
            color="primary"
            no-caps
            :label="$t('common.add')"
            @click="addPermission"
          />
        </div>
        <div
          v-for="(entry, index) in bundle.entries"
          :key="entry.permission"
          class="toolbar"
        >
          <strong>{{ entry.permission }}</strong>
          <label class="field"
            >{{ $t("access.level") }}
            <select v-model="entry.level">
              <option :value="undefined">{{ $t("access.default") }}</option>
              <option
                v-for="level in levelOptions"
                :key="level.value"
                :value="level.value"
              >
                {{ level.label }}
              </option>
            </select></label
          >
          <q-btn
            flat
            no-caps
            :label="$t('common.remove')"
            @click="bundle.entries.splice(index, 1)"
          />
        </div>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          :disabled="!bundle.entries.length"
          cancelable
          @cancel="open = false"
        />
      </form>
    </q-card>
  </q-dialog>
</template>

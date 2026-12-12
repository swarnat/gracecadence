<script setup lang="ts">
import type { Bundle, Grant, Group } from "../../types";
import type { TargetsOf } from "./access";

const props = defineProps<{
  grants: Grant[];
  groups: Group[];
  bundles: Bundle[];
  targets: TargetsOf;
  writable: boolean;
}>();
const emit = defineEmits<{ edit: [grant: Grant]; archive: [id: string] }>();
const recipient = (item: Grant) =>
  props.groups.find((group) => group.id === item.recipientId);
const role = (item: Grant) =>
  recipient(item)?.type.roles.find((entry) => entry.id === item.roleId)?.name;
const right = (item: Grant) =>
  item.permission ??
  props.bundles.find((bundle) => bundle.id === item.bundleId)?.name;
const target = (item: Grant) =>
  props.targets(item.scope).find((entry) => entry.id === item.scopeId)?.name;
</script>

<template>
  <div class="table-scroll">
    <table>
      <thead>
        <tr>
          <th>{{ $t("access.recipient") }}</th>
          <th>{{ $t("access.permission") }}</th>
          <th>{{ $t("access.scope") }}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="item in grants" :key="item.id">
          <td>
            {{ recipient(item)?.name ?? item.recipientId }}<br />{{
              role(item)
            }}
          </td>
          <td>
            {{ right(item) }}<span v-if="item.level"> · {{ item.level }}</span>
          </td>
          <td>{{ $t("access." + item.scope) }}<br />{{ target(item) }}</td>
          <td>
            <span v-if="item.archivedAt" class="pill ARCHIVED">{{
              $t("common.archived")
            }}</span>
            <div v-else-if="writable" class="actions">
              <q-btn
                flat
                no-caps
                :label="$t('common.edit')"
                @click="emit('edit', item)"
              /><q-btn
                flat
                no-caps
                :label="$t('common.archive')"
                @click="emit('archive', item.id)"
              />
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

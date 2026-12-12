<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result } from "../../api";
import { useLatest } from "../../latest";
import type { Member } from "../../types";
import GroupMemberTable from "./GroupMemberTable.vue";

const props = defineProps<{
  groupId: string;
  manageable: boolean;
  /** Changes after a membership was saved; reloads a shown history. */
  revision: number;
  run: (callback: () => Promise<void>) => Promise<void>;
}>();
const emit = defineEmits<{ edit: [member: Member] }>();
const timeline = ref<Member[]>();
const history = useLatest((signal, id: string) =>
  result(
    api.GET("/api/groups/{id}/member-history", {
      params: { path: { id } },
      signal,
    }),
  ),
);
async function show() {
  const entries = await history.run(props.groupId);
  if (entries) timeline.value = entries;
}
watch(
  () => props.groupId,
  () => {
    history.abort();
    timeline.value = undefined;
  },
);
watch(
  () => props.revision,
  () => {
    if (timeline.value) void props.run(show);
  },
);
</script>

<template>
  <section class="panel stack no-print">
    <div class="toolbar">
      <h2>{{ $t("common.history") }}</h2>
      <q-btn flat no-caps :label="$t('admin.show')" @click="run(show)" />
    </div>
    <div v-if="timeline" class="table-scroll">
      <GroupMemberTable
        :members="timeline"
        :manageable="manageable"
        history
        @edit="(member) => emit('edit', member)"
      />
    </div>
  </section>
</template>

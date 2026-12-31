<script setup lang="ts">
import { ref, watch } from "vue";
import { api, result } from "../../api";
import { useLatest } from "../../latest";
import { useOpenTasks } from "../../open-tasks";
import { useTask } from "../../task";
import type { FollowUpList, FollowUpsFilter } from "../../types";
import Feedback from "../Feedback.vue";
import PageButtons from "../PageButtons.vue";
import FollowUpCard from "./FollowUpCard.vue";

/** The follow-ups that match, page by page. */
const props = defineProps<{
  filter: Partial<FollowUpsFilter>;
  /** Set anew after something was added outside of the list. */
  saved?: { message: string };
}>();
const openTasks = useOpenTasks();
const { run, busy, error, notice } = useTask();
const page = ref(1);
const list = ref<FollowUpList>();
const latest = useLatest((signal) =>
  result(
    api.GET("/api/follow-ups", {
      params: { query: { ...props.filter, page: page.value } },
      signal,
    }),
  ),
);
async function load() {
  const found = await latest.run();
  if (!found) return;
  list.value = found;
  await openTasks.noticeShown(found.followUps.map(({ id }) => id));
}
function show(next: number) {
  page.value = next;
  return run(load);
}
const reload = (message = "") =>
  run(async () => {
    await load();
    await openTasks.refresh();
  }, message);
watch(
  () => props.saved,
  (saved) => void reload(saved?.message),
);
watch(
  () => JSON.stringify(props.filter),
  () => void show(1),
);
void run(load);
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <template v-if="list">
    <p v-if="!list.followUps.length" class="muted">
      {{ $t("followUps.empty") }}
    </p>
    <ul v-else class="entries">
      <li v-for="followUp in list.followUps" :key="followUp.id">
        <FollowUpCard
          :follow-up="followUp"
          :show-person="!filter.personId"
          @changed="reload"
        />
      </li>
    </ul>
    <PageButtons
      :page="page"
      :has-more="list.hasMore"
      :busy="busy"
      @page="show"
    />
  </template>
</template>

<style scoped>
.entries {
  list-style: none;
  margin: 0;
  padding: 0;
}
.entries li + li {
  border-top: 1px solid var(--line);
  margin-top: var(--space-4);
  padding-top: var(--space-4);
}
</style>

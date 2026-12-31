<script setup lang="ts">
import { postEditorPermissions } from "@gemeinde/contracts/access";
import { computed, ref } from "vue";
import { api, result } from "../../api";
import { useLatest } from "../../latest";
import { useOpenTasks } from "../../open-tasks";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Group, PostPage, PostState } from "../../types";
import Feedback from "../Feedback.vue";
import PageButtons from "../PageButtons.vue";
import PostCard from "./PostCard.vue";
import PostDialog from "./PostDialog.vue";

/** The posts that the reader may see, of all groups or of a single one. */
const props = defineProps<{ group?: Group }>();
const postStates: PostState[] = ["PUBLISHED", "DRAFT", "SCHEDULED", "ARCHIVED"];
const session = useSession();
const openTasks = useOpenTasks();
const { run, busy, error, notice } = useTask();
const state = ref<PostState>("PUBLISHED");
const mine = ref(false);
const page = ref(1);
const list = ref<PostPage>();
const writing = ref(false);

const target = computed(
  () =>
    props.group && {
      groupIds: [props.group.id],
      campusId: props.group.campusId,
    },
);
/** Drafts and archived posts show only to those who work on them. */
const isEditor = computed(() =>
  target.value
    ? session.canAny(postEditorPermissions, target.value)
    : session.hasAny(postEditorPermissions),
);
const canWrite = computed(() => {
  if (session.readOnly) return false;
  if (!props.group) return session.has("post.edit");
  return (
    session.can("post.edit", target.value) &&
    ["DRAFT", "ACTIVE"].includes(props.group.state)
  );
});

const latest = useLatest((signal) =>
  result(
    api.GET("/api/posts", {
      params: {
        query: {
          state: state.value,
          groupId: props.group?.id,
          mine: mine.value ? "true" : undefined,
          page: page.value,
        },
      },
      signal,
    }),
  ),
);
async function load(): Promise<void> {
  const loaded = await latest.run();
  if (!loaded) return;
  // The last post of a page leaves an empty page behind.
  if (!loaded.posts.length && page.value > 1) {
    page.value--;
    return load();
  }
  list.value = loaded;
  if (!session.readOnly)
    void openTasks.noticeShown(loaded.posts.map(({ id }) => id));
}
function show(next: number) {
  page.value = next;
  return run(load);
}
/** Follows a post to the list that it belongs to now. */
function changed(next: PostState) {
  writing.value = false;
  if (state.value !== next) {
    state.value = next;
    page.value = 1;
  }
  return run(load, "common.saved");
}
void run(load);
</script>

<template>
  <section
    v-if="!group || isEditor || list?.posts.length || error"
    class="stack no-print"
    :aria-label="$t('posts.title')"
  >
    <div class="toolbar">
      <h2 v-if="group">{{ $t("posts.title") }}</h2>
      <label v-else-if="session.has('post.read')" class="check">
        <input v-model="mine" type="checkbox" @change="show(1)" />
        {{ $t("posts.mine") }}
      </label>
      <div class="actions">
        <select
          v-if="isEditor"
          v-model="state"
          :aria-label="$t('posts.state')"
          @change="show(1)"
        >
          <option v-for="option in postStates" :key="option" :value="option">
            {{ $t("posts.filters." + option) }}
          </option>
        </select>
        <q-btn
          v-if="canWrite"
          flat
          no-caps
          :label="$t('images.title')"
          :to="{ path: '/bilder', query: { gruppe: group?.id } }"
        />
        <q-btn
          v-if="canWrite"
          color="primary"
          no-caps
          :label="$t('posts.new')"
          @click="writing = true"
        />
      </div>
    </div>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <PostCard
      v-for="post in list?.posts"
      :key="post.id"
      :post="post"
      :level="group ? 'h3' : 'h2'"
      @changed="changed"
      @deleted="run(load, 'posts.deleted')"
    />
    <p v-if="list && !list.posts.length && !busy" class="muted">
      {{ $t("posts.empty." + state) }}
    </p>
    <PageButtons
      v-if="list"
      :page="page"
      :has-more="list.hasMore"
      :busy="busy"
      @page="show"
    />
    <PostDialog
      v-if="writing"
      :group-id="group?.id"
      @saved="changed"
      @close="writing = false"
    />
  </section>
</template>

<style scoped>
.toolbar select {
  width: auto;
}
</style>

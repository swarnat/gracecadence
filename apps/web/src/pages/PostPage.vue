<script setup lang="ts">
import { ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import PostCard from "../components/posts/PostCard.vue";
import { useLatest } from "../latest";
import { useTask } from "../task";
import type { Post } from "../types";

/** A single post, for links to it. */
const route = useRoute();
const router = useRouter();
const { run, busy, error, notice } = useTask();
const post = ref<Post>();
const latest = useLatest((signal, id: string) =>
  result(api.GET("/api/posts/{id}", { params: { path: { id } }, signal })),
);
async function load() {
  post.value = await latest.run(String(route.params.id));
}
watch(
  () => route.params.id,
  (id) => {
    if (id) void run(load);
  },
  { immediate: true },
);
</script>

<template>
  <PageHeading :title="$t('posts.title')">
    <template #breadcrumb>
      <RouterLink to="/beitraege">{{ $t("posts.all") }}</RouterLink>
    </template>
  </PageHeading>
  <div class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <PostCard
      v-if="post"
      :post="post"
      level="h2"
      @changed="run(load, 'common.saved')"
      @deleted="router.push('/beitraege')"
    />
  </div>
</template>

<script setup lang="ts">
import PageHeading from "../components/PageHeading.vue";
import PostList from "../components/posts/PostList.vue";
</script>

<template>
  <PageHeading :title="$t('posts.title')" :summary="$t('posts.summary')" />
  <PostList />
</template>

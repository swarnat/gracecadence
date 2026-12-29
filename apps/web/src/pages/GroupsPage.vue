<script setup lang="ts">
import PageHeading from "../components/PageHeading.vue";
import GroupDirectory from "../components/groups/GroupDirectory.vue";
</script>

<template>
  <PageHeading :title="$t('group.title')" :summary="$t('group.summary')" />
  <GroupDirectory />
</template>

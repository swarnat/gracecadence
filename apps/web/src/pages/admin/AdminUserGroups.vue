<script setup lang="ts">
import GroupDirectory from "../../components/groups/GroupDirectory.vue";
import { useAdminStore } from "./store";

const store = useAdminStore();
</script>

<template>
  <GroupDirectory user-groups @saved="store.reload('groups')" />
</template>

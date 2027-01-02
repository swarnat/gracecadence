<script setup lang="ts">
import type { PublicGroup } from "../../types";

/** Campus and meeting times as anybody sees them. */
defineProps<{ group: Pick<PublicGroup, "campus" | "meetingTimes"> }>();
</script>

<template>
  <dl v-if="group.campus || group.meetingTimes" class="gp-dl">
    <div v-if="group.meetingTimes">
      <dt>{{ $t("publicPages.groups.meetingTimes") }}</dt>
      <dd>{{ group.meetingTimes }}</dd>
    </div>
    <div v-if="group.campus">
      <dt>{{ $t("publicPages.events.campus") }}</dt>
      <dd>{{ group.campus.name }}</dd>
    </div>
  </dl>
</template>

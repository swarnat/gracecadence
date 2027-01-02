<script setup lang="ts">
import { computed } from "vue";
import { usePublicFrame } from "../../public-frame";

/** Reminds of the pages that the law asks for next to public content. */
const frame = usePublicFrame();
const missing = computed(
  () =>
    frame.value !== undefined &&
    !(frame.value.imprintUrl && frame.value.privacyUrl),
);
</script>

<template>
  <p v-if="missing" class="muted">{{ $t("publicPages.missingLinks") }}</p>
</template>

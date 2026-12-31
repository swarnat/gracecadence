<script setup lang="ts">
import { markdownNodes } from "../../markdown";

const props = defineProps<{ text: string }>();
const Content = () => markdownNodes(props.text);
</script>

<template>
  <div class="markdown"><Content /></div>
</template>

<style scoped>
.markdown {
  display: grid;
  gap: var(--space-3);
  overflow-wrap: anywhere;
}
.markdown :deep(:is(h4, h5, ul, ol, blockquote)) {
  margin: 0;
}
.markdown :deep(h4) {
  font: var(--type-title-3);
}
.markdown :deep(h5) {
  font: var(--type-body-strong);
}
.markdown :deep(blockquote) {
  border-left: 3px solid var(--line);
  color: var(--text-2);
  padding-left: var(--space-3);
}
</style>

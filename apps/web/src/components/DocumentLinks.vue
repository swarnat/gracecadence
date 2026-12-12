<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{ base: string; cover: boolean; share?: boolean }>();
defineEmits<{ copy: [path: string] }>();

const files = computed(() => [
  {
    label: "PDF",
    action: "PDF herunterladen",
    path: props.base + "/ausgabe.pdf",
    target: undefined,
  },
  ...(props.cover
    ? [
        {
          label: "Titelbild",
          action: "Titelbild öffnen",
          path: props.base + "/titelbild",
          target: "_blank",
        },
      ]
    : []),
]);
</script>

<template>
  <div class="actions document-links">
    <span v-for="file in files" :key="file.path">
      <a :href="file.path" :target="file.target" rel="noopener noreferrer">{{
        file.action
      }}</a>
      <q-btn
        v-if="share"
        flat
        dense
        no-caps
        color="primary"
        label="Link kopieren"
        :aria-label="file.label + '-Link kopieren'"
        @click="$emit('copy', file.path)"
      />
    </span>
  </div>
</template>

<style scoped>
.document-links > span {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
</style>

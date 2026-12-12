<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";

const props = defineProps<{ base: string; cover: boolean; share?: boolean }>();
defineEmits<{ copy: [path: string] }>();
const { t } = useI18n();

const files = computed(() => [
  {
    label: t("documents.links.pdf"),
    action: t("documents.links.downloadPdf"),
    path: props.base + "/ausgabe.pdf",
    target: undefined,
  },
  ...(props.cover
    ? [
        {
          label: t("documents.links.cover"),
          action: t("documents.links.openCover"),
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
        :label="$t('documents.links.copy')"
        :aria-label="$t('documents.links.copyLabel', { label: file.label })"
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

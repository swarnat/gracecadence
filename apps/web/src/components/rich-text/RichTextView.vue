<script setup lang="ts">
import type { RichText } from "@gemeinde/contracts/rich-text";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { imageUrl } from "../../image-url";
import { richTextNodes, type ShownImage } from "./rich-text-nodes";
import "./rich-text.css";

/** Formatted text to read. Images open large. */
const props = defineProps<{ text: RichText }>();
const { t } = useI18n();
const shown = ref<ShownImage>();
const Content = () =>
  richTextNodes(props.text.content, {
    open: (image) => (shown.value = image),
    openLabel: t("richText.openImage"),
  });
</script>

<template>
  <div class="rich-text"><Content /></div>
  <q-dialog
    v-if="shown"
    model-value
    :aria-label="shown.alt || $t('richText.openImage')"
    @update:model-value="shown = undefined"
  >
    <q-card class="large-image">
      <img :src="imageUrl(shown.imageId)" :alt="shown.alt" />
      <div class="actions">
        <span v-if="shown.alt" class="small">{{ shown.alt }}</span>
        <q-btn
          flat
          no-caps
          :label="$t('common.close')"
          @click="shown = undefined"
        />
      </div>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.large-image {
  background: var(--surface);
  border-radius: var(--radius-2xl);
  display: grid;
  gap: var(--space-2);
  max-width: min(95vw, 1200px);
  padding: var(--space-3);
}
.large-image img {
  display: block;
  margin: 0 auto;
  max-height: 80vh;
  max-width: 100%;
}
.actions {
  justify-content: space-between;
}
</style>

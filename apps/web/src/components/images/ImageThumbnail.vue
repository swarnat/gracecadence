<script setup lang="ts">
import { imageUrl } from "../../image-url";
import type { Image } from "../../types";

/** Reduced image that keeps its place while the file loads. */
defineProps<{ image: Pick<Image, "id" | "width" | "height"> }>();
</script>

<template>
  <img
    class="thumbnail"
    :src="imageUrl(image.id, 'small')"
    :width="image.width"
    :height="image.height"
    alt=""
    loading="lazy"
  />
</template>

<style scoped>
.thumbnail {
  aspect-ratio: 4 / 3;
  background: var(--surface-2);
  border-radius: var(--radius-sm);
  display: block;
  height: auto;
  object-fit: contain;
  width: 100%;
}
</style>

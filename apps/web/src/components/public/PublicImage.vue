<script setup lang="ts">
import type { PublicProfile } from "../../types";

/**
 * Title image of a published group or offer. A long list loads only the images
 * that somebody scrolls to.
 */
defineProps<{ image: NonNullable<PublicProfile["image"]> }>();
</script>

<template>
  <img
    class="image"
    loading="lazy"
    :src="'/api/public/images/' + image.id"
    :width="image.width"
    :height="image.height"
    :alt="image.alt"
  />
</template>

<style scoped>
.image {
  border-radius: var(--radius-sm);
  display: block;
  height: auto;
  max-width: 100%;
}
</style>

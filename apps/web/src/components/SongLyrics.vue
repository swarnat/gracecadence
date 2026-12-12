<script setup lang="ts">
import type { SongDetail } from "../types";

defineProps<{ sections: SongDetail["sections"] }>();
</script>

<template>
  <section class="song-lyrics" :aria-label="$t('songs.lyrics.title')">
    <h3>{{ $t("songs.lyrics.title") }}</h3>
    <div v-for="section in sections" :key="section.position" class="song-verse">
      <h4>
        {{
          section.label ||
          $t("songs.lyrics.unnamed", { position: section.position })
        }}
      </h4>
      <pre v-if="section.text">{{ section.text }}</pre>
      <p v-else class="small muted">{{ $t("songs.lyrics.empty") }}</p>
    </div>
  </section>
</template>

<style scoped>
.song-lyrics {
  display: grid;
  align-content: start;
  gap: var(--space-4);
}
.song-verse h4 {
  font: var(--type-label);
  margin: 0 0 var(--space-1);
  overflow-wrap: anywhere;
}
.song-verse pre {
  font: inherit;
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

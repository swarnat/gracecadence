<script setup lang="ts">
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";

type SongDetail = z.infer<typeof dto.songDetail>;

defineProps<{ sections: SongDetail["sections"] }>();
</script>

<template>
  <section class="song-lyrics" aria-label="Liedtext">
    <h3>Liedtext</h3>
    <div v-for="section in sections" :key="section.position" class="song-verse">
      <h4>
        {{ section.label || `Unbenannter Abschnitt ${section.position}` }}
      </h4>
      <pre v-if="section.text">{{ section.text }}</pre>
      <p v-else class="small muted">Kein Text in diesem Abschnitt.</p>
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
  font: var(--text-field-label);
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

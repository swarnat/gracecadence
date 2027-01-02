<script setup lang="ts">
import { onMounted, onUnmounted, useTemplateRef, watch } from "vue";
import { berlinTime, formatToday } from "../../date";
import { screenTime } from "../../screen";
import type { ScreenView } from "../../types";

/** The next events, as large as the whole list fits on the screen. */
const props = defineProps<{
  parish: string | undefined;
  events: ScreenView["events"];
  now: Date;
}>();
const content = useTemplateRef<HTMLElement>("content");

/** Width of the layout at which a line is easy to read from afar. */
const readableWidth = 870;
const smallestZoom = 0.5;
const zoomStep = 0.05;

/** Lines wrap differently at each size, so the sizes are tried in turn. */
function fit() {
  const element = content.value;
  if (!element) return;
  let zoom = Math.max(1, window.innerWidth / readableWidth);
  element.style.setProperty("zoom", String(zoom));
  while (
    zoom > smallestZoom &&
    element.getBoundingClientRect().height > window.innerHeight
  ) {
    zoom -= zoomStep;
    element.style.setProperty("zoom", String(zoom));
  }
}
onMounted(() => {
  fit();
  window.addEventListener("resize", fit);
  // The size of the text changes once the font has arrived.
  void document.fonts.ready.then(fit);
});
onUnmounted(() => window.removeEventListener("resize", fit));
watch(props, fit, { flush: "post" });
</script>

<template>
  <div ref="content" class="content">
    <header>
      <h1>{{ parish ?? $t("screens.welcome") }}</h1>
      <p>{{ formatToday(now) }}, {{ berlinTime(now) }}</p>
    </header>
    <p v-if="!events.length" class="muted">{{ $t("screens.noEvents") }}</p>
    <ul v-else>
      <li v-for="event in events" :key="event.id">
        <p class="time">{{ screenTime(event, now, $t) }}</p>
        <h2 :class="{ canceled: event.canceled }">{{ event.title }}</h2>
        <p>
          <span v-if="event.canceled" class="pill ARCHIVED">{{
            $t("publicPages.events.canceled")
          }}</span>
          {{ [event.venue.name, event.venue.room].filter(Boolean).join(" · ") }}
        </p>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.content {
  display: grid;
  gap: var(--space-6);
  padding: var(--space-6);
}
header {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-6);
  align-items: baseline;
  justify-content: space-between;
  font: var(--type-title-3);
}
h1 {
  font: var(--type-page-title);
}
h2 {
  font: var(--type-page-title);
  overflow-wrap: anywhere;
}
.canceled {
  text-decoration: line-through;
}
ul {
  display: grid;
  gap: var(--space-4);
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  border-top: 1px solid var(--line);
  padding-top: var(--space-3);
}
.time {
  color: var(--primary);
  font: var(--type-title-3);
}
</style>

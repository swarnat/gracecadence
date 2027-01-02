<script setup lang="ts">
import { secondsPerSlideDefault } from "@gemeinde/contracts/announcements";
import { computed, onUnmounted, ref, shallowRef } from "vue";
import { api, ApiError, inBackground, result } from "../api";
import { berlinTime, formatToday } from "../date";
import { usePublicFrame } from "../public-frame";
import { screenSteps, screenTime } from "../screen";
import type { ScreenView } from "../types";

/** Runs for weeks without anybody touching it. */
const token = new URLSearchParams(location.hash.slice(1)).get("token") ?? "";
const refreshInterval = 120_000;
const clockInterval = 20_000;
const secondsPerEvents = 20;

const frame = usePublicFrame();
const view = shallowRef<ScreenView>();
/** Object URLs of the announcements, kept for times without a network. */
const images = shallowRef(new Map<string, string>());
const now = ref(new Date());
const updatedAt = ref("");
const offline = ref(false);
const gone = ref(!token);

const loadImage = (announcementId: string) =>
  result(
    api.POST("/api/public/screens/image", {
      body: { token, announcementId },
      parseAs: "blob",
      ...inBackground,
    }),
  );
async function loadImages(ids: string[]) {
  const kept = new Map<string, string>();
  for (const id of ids) {
    // An image that fails is tried again with the next refresh.
    const url =
      images.value.get(id) ??
      (await loadImage(id).then(
        (image) => URL.createObjectURL(image),
        () => undefined,
      ));
    if (url) kept.set(id, url);
  }
  for (const [id, url] of images.value)
    if (!kept.has(id)) URL.revokeObjectURL(url);
  images.value = kept;
}
/** The server no longer knows the link. */
const isRefused = (error: unknown) =>
  error instanceof ApiError && [400, 404].includes(error.status);

async function refresh() {
  try {
    view.value = await result(
      api.POST("/api/public/screens/view", {
        body: { token },
        ...inBackground,
      }),
    );
    updatedAt.value = new Date().toISOString();
    offline.value = false;
    await loadImages(view.value.announcements.map(({ id }) => id));
  } catch (error) {
    offline.value = true;
    if (!isRefused(error)) return;
    gone.value = true;
    view.value = undefined;
    await loadImages([]);
  }
}

const steps = computed(() =>
  view.value ? screenSteps(view.value, images.value, now.value) : [],
);
const position = ref(0);
const step = computed(() => steps.value[position.value % steps.value.length]);
let turn: ReturnType<typeof setTimeout>;
function next() {
  const seconds = step.value?.image ? secondsPerSlideDefault : secondsPerEvents;
  turn = setTimeout(() => {
    position.value = (position.value + 1) % Math.max(steps.value.length, 1);
    next();
  }, seconds * 1000);
}

/** One refresh at a time, and none after the link has ended. */
let following: ReturnType<typeof setTimeout>;
async function follow() {
  if (gone.value) return;
  await refresh();
  following = setTimeout(() => void follow(), refreshInterval);
}
const clock = setInterval(() => {
  now.value = new Date();
}, clockInterval);
void follow();
next();
onUnmounted(() => {
  clearInterval(clock);
  clearTimeout(turn);
  clearTimeout(following);
});
</script>

<template>
  <main class="screen">
    <p v-if="gone" class="center" role="alert">{{ $t("screens.gone") }}</p>
    <Transition v-else name="turn" mode="out-in">
      <img
        v-if="step?.image"
        :key="step.key"
        class="picture"
        :src="step.image"
        :alt="$t('screens.announcement')"
      />
      <div v-else-if="step?.events" :key="step.key" class="content">
        <header>
          <h1>{{ frame?.parish ?? $t("screens.welcome") }}</h1>
          <p>{{ formatToday(now) }}, {{ berlinTime(now) }}</p>
        </header>
        <p v-if="!step.events.length" class="muted">
          {{ $t("screens.noEvents") }}
        </p>
        <ul v-else>
          <li v-for="event in step.events" :key="event.id">
            <p class="time">{{ screenTime(event, now, $t) }}</p>
            <h2 :class="{ canceled: event.canceled }">{{ event.title }}</h2>
            <p>
              <span v-if="event.canceled" class="pill ARCHIVED">{{
                $t("publicPages.events.canceled")
              }}</span>
              {{
                [event.venue.name, event.venue.room].filter(Boolean).join(" · ")
              }}
            </p>
          </li>
        </ul>
      </div>
    </Transition>
    <p v-if="offline && !gone" class="offline" role="status">
      {{
        $t("screens.offline", {
          time: updatedAt ? berlinTime(updatedAt) : "–",
        })
      }}
    </p>
  </main>
</template>

<style scoped>
.screen {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: var(--surface);
  color: var(--text);
}
.content,
.center,
.offline {
  zoom: 1.2;
}
.content {
  display: grid;
  gap: var(--space-6);
  padding: var(--space-6);
}
.center {
  padding: var(--space-6);
  font: var(--type-title-2);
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
.picture {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.offline {
  position: absolute;
  right: 0;
  bottom: 0;
  padding: var(--space-1) var(--space-3);
  background: var(--warning-soft);
  color: var(--warning);
}
@media (min-width: 1200px) {
  .content,
  .center {
    zoom: 1.6;
  }
}
@media (min-width: 1800px) {
  .content,
  .center {
    zoom: 2.2;
  }
}
@media (min-width: 3600px) {
  .content,
  .center {
    zoom: 4.4;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .turn-enter-active,
  .turn-leave-active {
    transition: opacity 0.6s;
  }
  .turn-enter-from,
  .turn-leave-to {
    opacity: 0;
  }
}
</style>

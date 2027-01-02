<script setup lang="ts">
import { secondsPerSlideDefault } from "@gemeinde/contracts/announcements";
import { computed, onUnmounted, ref, shallowRef } from "vue";
import { api, ApiError, inBackground, result } from "../api";
import ScreenEvents from "../components/screens/ScreenEvents.vue";
import { berlinTime } from "../date";
import { usePublicFrame } from "../public-frame";
import { screenSteps } from "../screen";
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
let left = false;
async function follow() {
  if (gone.value) return;
  await refresh();
  if (left) {
    await loadImages([]);
    return;
  }
  following = setTimeout(() => void follow(), refreshInterval);
}
const clock = setInterval(() => {
  now.value = new Date();
}, clockInterval);
void follow();
next();
onUnmounted(() => {
  left = true;
  clearInterval(clock);
  clearTimeout(turn);
  clearTimeout(following);
  void loadImages([]);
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
      <ScreenEvents
        v-else-if="step?.events"
        :key="step.key"
        :parish="frame?.parish"
        :events="step.events"
        :now="now"
      />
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
.center,
.offline {
  zoom: 1.2;
}
.center {
  padding: var(--space-6);
  font: var(--type-title-2);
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
  .center {
    zoom: 1.6;
  }
}
@media (min-width: 1800px) {
  .center {
    zoom: 2.2;
  }
}
@media (min-width: 3600px) {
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

<script setup lang="ts">
import {
  announcementSlideLimit,
  secondsPerSlideDefault,
  secondsPerSlideRange,
} from "@gemeinde/contracts/announcements";
import { computed, ref } from "vue";
import { api, result, saveDownload } from "../api";
import { berlinDay } from "../date";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";

const props = defineProps<{ announcementIds: string[] }>();
const { run, error, busy, notice } = useTask();
const secondsPerSlide = ref(secondsPerSlideDefault);
const tooMany = computed(
  () => props.announcementIds.length > announcementSlideLimit,
);

function generate() {
  return run(async () => {
    const video = await result(
      api.POST("/api/announcements/video", {
        body: {
          announcementIds: props.announcementIds,
          secondsPerSlide: secondsPerSlide.value,
        },
        parseAs: "blob",
      }),
    );
    saveDownload(video, "abkuendigungen-" + berlinDay() + ".mp4");
  }, "announcements.generated");
}
</script>

<template>
  <form class="stack" @submit.prevent="generate">
    <fieldset class="panel video-options">
      <legend>{{ $t("announcements.videoOptions") }}</legend>
      <label class="field"
        >{{ $t("announcements.secondsPerSlide") }}
        <input
          v-model.number="secondsPerSlide"
          type="number"
          :min="secondsPerSlideRange.min"
          :max="secondsPerSlideRange.max"
          step="1"
          required
          :disabled="busy"
        />
      </label>
      <div class="generate">
        <q-btn
          class="generate-button"
          type="submit"
          unelevated
          no-caps
          size="lg"
          color="primary"
          :label="$t('announcements.generate')"
          :disable="busy || tooMany || !announcementIds.length"
        />
        <span class="muted">{{
          $t("announcements.selection", { count: announcementIds.length })
        }}</span>
      </div>
      <p v-if="tooMany" class="error" role="alert">
        {{ $t("announcements.tooMany", { limit: announcementSlideLimit }) }}
      </p>
      <p v-if="busy" class="muted">{{ $t("announcements.generating") }}</p>
    </fieldset>
    <Feedback :error="error" :busy="busy" :notice="notice" />
  </form>
</template>

<style scoped>
.video-options {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.video-options legend {
  font: var(--type-label);
}
.generate-button {
  height: auto;
  min-height: 48px;
  padding-block: var(--space-2);
}
.generate {
  display: grid;
  justify-items: center;
  gap: var(--space-2);
}
</style>

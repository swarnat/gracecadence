<script setup lang="ts">
import { announcementImageLimit } from "@gemeinde/contracts/announcements";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { addDays, berlinDay } from "../date";
import { chosenFiles } from "../dom";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";

const emit = defineEmits<{ uploaded: [] }>();
const { t } = useI18n();
const { run, error, busy, notice } = useTask();
const limit = announcementImageLimit / (1024 * 1024);
const daysPerWeek = 7;
const today = berlinDay();
const deleteOn = ref(addDays(today, daysPerWeek));
const files = ref<File[]>([]);
const failures = ref<string[]>([]);
const input = ref<HTMLInputElement>();
const ready = computed(() => !!files.value.length && !!deleteOn.value);

async function uploadFile(image: File) {
  if (image.size > announcementImageLimit)
    throw new Error(t("announcements.tooLarge", { limit }));
  const body = new FormData();
  body.append("deleteOn", deleteOn.value);
  body.append("image", image);
  await result(
    api.POST("/api/announcements", {
      body: { deleteOn: deleteOn.value, image: image.name },
      bodySerializer: () => body,
    }),
  );
}

function upload() {
  return run(async () => {
    failures.value = [];
    // One after the other, so the list keeps the chosen order.
    for (const image of files.value)
      try {
        await uploadFile(image);
      } catch (cause) {
        const reason =
          cause instanceof Error
            ? cause.message
            : t("announcements.uploadFailed");
        failures.value.push(image.name + " · " + reason);
      }
    const complete = !failures.value.length;
    files.value = [];
    if (input.value) input.value.value = "";
    emit("uploaded");
    if (complete) notice.value = t("announcements.uploaded");
  });
}
</script>

<template>
  <form class="panel stack" @submit.prevent="upload">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <div class="fields">
      <label class="field"
        >{{ $t("announcements.files", { limit }) }}
        <input
          ref="input"
          type="file"
          accept="image/jpeg,image/png"
          multiple
          :disabled="busy"
          @change="files = chosenFiles($event)"
        />
      </label>
      <label class="field"
        >{{ $t("announcements.deleteOn") }}
        <input
          v-model="deleteOn"
          type="date"
          :min="today"
          required
          :disabled="busy"
        />
      </label>
    </div>
    <p class="muted hint">{{ $t("announcements.deleteHint") }}</p>
    <ul v-if="failures.length" class="error" role="alert">
      <li v-for="(message, index) in failures" :key="index">{{ message }}</li>
    </ul>
    <FormActions
      :label="$t('announcements.upload')"
      :busy="busy"
      :disabled="!ready"
    />
  </form>
</template>

<style scoped>
.hint {
  margin: 0;
}
</style>

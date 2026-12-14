<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { fromBerlin } from "../date";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import type { ResourceView } from "../types";

/** Booking draft with Berlin wall-clock times; undefined closes the dialog. */
const book = defineModel<{ id: string; start: string; end: string }>();
defineProps<{ bookable: ResourceView[] }>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const { run, busy, error } = useTask();
const availability = ref<boolean>();
watch(
  () => [book.value?.id, book.value?.start, book.value?.end],
  () => {
    availability.value = undefined;
  },
);

function draft() {
  if (!book.value) throw new Error(t("common.failed"));
  const startsAt = fromBerlin(book.value.start);
  const endsAt = fromBerlin(book.value.end);
  if (!startsAt || !endsAt || startsAt >= endsAt)
    throw new Error(t("calendar.timeInvalid"));
  return { resourceId: book.value.id, startsAt, endsAt };
}
function check() {
  return run(async () => {
    const response = await result(
      api.POST("/api/resources/availability", { body: draft() }),
    );
    availability.value = response.conflicts.length === 0;
  });
}
function send() {
  return run(async () => {
    await result(api.POST("/api/resources/bookings", { body: draft() }));
    book.value = undefined;
    emit("saved");
  }, "common.saved");
}
</script>

<template>
  <q-dialog :model-value="!!book" @update:model-value="book = undefined"
    ><q-card v-if="book" class="dialog-panel stack">
      <form class="stack" @submit.prevent="send">
        <h2>{{ $t("resources.book") }}</h2>
        <Feedback :busy="busy" :error="error" />
        <label class="field"
          >{{ $t("resources.title")
          }}<select v-model="book.id" required>
            <option v-for="item in bookable" :key="item.id" :value="item.id">
              {{ item.name }}
            </option>
          </select></label
        >
        <label class="field"
          >{{ $t("calendar.begins")
          }}<input v-model="book.start" type="datetime-local" required
        /></label>
        <label class="field"
          >{{ $t("calendar.ends")
          }}<input v-model="book.end" type="datetime-local" required
        /></label>
        <p v-if="availability !== undefined" role="status">
          {{ $t(availability ? "resources.available" : "resources.conflicts") }}
        </p>
        <FormActions :label="$t('resources.send')" :busy="busy">
          <q-btn
            outline
            color="primary"
            no-caps
            :label="$t('resources.availability')"
            :disable="busy"
            @click="check"
          />
        </FormActions>
      </form> </q-card
  ></q-dialog>
</template>

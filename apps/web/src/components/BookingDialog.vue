<script setup lang="ts">
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { fromBerlin } from "../date";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import type { BookingDraft, ResourceView } from "../types";

/** Undefined closes the dialog. */
const book = defineModel<BookingDraft>();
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

function draft({ start, end, id }: BookingDraft) {
  const startsAt = fromBerlin(start);
  const endsAt = fromBerlin(end);
  if (!startsAt || !endsAt || startsAt >= endsAt)
    throw new Error(t("calendar.timeInvalid"));
  return { resourceId: id, startsAt, endsAt };
}
function check() {
  const current = book.value;
  if (!current) return;
  return run(async () => {
    const response = await result(
      api.POST("/api/resources/availability", { body: draft(current) }),
    );
    availability.value = response.conflicts.length === 0;
  });
}
function send() {
  const current = book.value;
  if (!current) return;
  return run(async () => {
    const body = { ...draft(current), purpose: current.purpose };
    await result(api.POST("/api/resources/bookings", { body }));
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
        <label class="field"
          >{{ $t("resources.purpose")
          }}<input
            v-model.trim="book.purpose"
            maxlength="300"
            required
            aria-describedby="purpose-hint"
        /></label>
        <p id="purpose-hint" class="muted">{{ $t("resources.purposeHint") }}</p>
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

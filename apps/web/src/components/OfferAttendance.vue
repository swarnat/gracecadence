<script setup lang="ts">
import { attendedLimit } from "@gemeinde/contracts/registrations";
import { ref, watch } from "vue";
import { api, result } from "../api";
import { formatNumber } from "../date";
import { useTask } from "../task";
import type { OfferGroup } from "../types";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";

const props = defineProps<{
  offer: NonNullable<OfferGroup["offer"]>;
  editable: boolean;
}>();
const emit = defineEmits<{ saved: [] }>();
const { run, busy, error, notice } = useTask();
/** An empty field clears the number. */
const attended = ref<number | "">("");
watch(
  () => props.offer.attended,
  (saved) => {
    attended.value = saved ?? "";
  },
  { immediate: true },
);

const save = () =>
  run(async () => {
    await result(
      api.PATCH("/api/offers/{id}/attendance", {
        params: { path: { id: props.offer.id } },
        body: {
          attended: attended.value === "" ? null : attended.value,
          revision: props.offer.revision,
        },
      }),
    );
    emit("saved");
  }, "common.saved");
</script>

<template>
  <section class="panel stack" :aria-label="$t('facts.attendance.title')">
    <h2>{{ $t("facts.attendance.title") }}</h2>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <form v-if="editable" class="stack" @submit.prevent="save">
      <label class="field number"
        >{{ $t("facts.attendance.label") }}
        <input
          v-model.number="attended"
          type="number"
          min="0"
          :max="attendedLimit"
          step="1"
        />
      </label>
      <p class="hint">{{ $t("facts.attendance.hint") }}</p>
      <FormActions :label="$t('common.save')" :busy="busy" outline />
    </form>
    <p v-else>
      {{
        offer.attended === null
          ? $t("facts.attendance.unknown")
          : formatNumber(offer.attended)
      }}
    </p>
  </section>
</template>

<style scoped>
.number {
  max-width: 240px;
}
</style>

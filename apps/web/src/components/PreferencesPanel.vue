<script setup lang="ts">
import { ref } from "vue";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
const props = defineProps<{ writable: boolean }>();
type Preference = z.infer<typeof dto.preferenceView>;
const entries = ref<Preference[]>([]);
const { run, busy, error, notice } = useTask();
void run(async () => {
  entries.value = await result(api.GET("/api/my-services/preferences"));
});
function save(entry: Preference) {
  return run(async () => {
    if (!props.writable) return;
    await result(
      api.PUT("/api/my-services/preferences/{id}", {
        params: { path: { id: entry.serviceId } },
        body: {
          preference: entry.preference,
          monthlyLimit: entry.monthlyLimit || null,
        },
      }),
    );
  }, "common.saved");
}
</script>
<template>
  <section v-if="entries.length || error" class="panel stack">
    <h2>{{ $t("availability.preferences") }}</h2>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <form
      v-for="entry in entries"
      :key="entry.serviceId"
      class="stack"
      @submit.prevent="save(entry)"
    >
      <h3>{{ entry.serviceName }}</h3>
      <div class="fields">
        <label class="field"
          >{{ $t("availability.preferences")
          }}<select v-model="entry.preference" :disabled="!writable">
            <option :value="null">{{ $t("availability.neutral") }}</option>
            <option value="PREFERRED">
              {{ $t("availability.PREFERRED") }}
            </option>
            <option value="RELUCTANT">
              {{ $t("availability.RELUCTANT") }}
            </option>
          </select></label
        >
        <label class="field"
          >{{ $t("availability.limit")
          }}<input
            v-model.number="entry.monthlyLimit"
            type="number"
            min="1"
            max="50"
            :disabled="!writable"
        /></label>
      </div>
      <div v-if="writable">
        <q-btn
          type="submit"
          outline
          color="primary"
          no-caps
          :label="$t('common.save')"
          :disable="busy"
        />
      </div>
    </form>
  </section>
</template>

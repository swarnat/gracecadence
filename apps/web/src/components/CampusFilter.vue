<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api, result } from "../api";
import {
  campusChoices,
  rememberCampus,
  rememberedCampus,
  usableCampus,
} from "../campus-filter";
import type { EventGroup, NamedRecord } from "../types";
import SelectFilter from "./SelectFilter.vue";

/** Narrows a plan to one campus and remembers the choice on this device. */
const model = defineModel<string>({ required: true });
const props = defineProps<{ groups: EventGroup[] }>();
const campuses = ref<NamedRecord[]>([]);
const choices = computed(() => campusChoices(campuses.value, props.groups));
watch(choices, (next) => {
  model.value = usableCampus(next, rememberedCampus());
});
const choice = computed({
  get: () => model.value,
  set: (id) => {
    rememberCampus(id);
    model.value = id;
  },
});

async function load() {
  try {
    campuses.value = (await result(api.GET("/api/directory"))).campuses;
  } catch {
    // Without the names the plan simply shows every campus.
  }
}
void load();
</script>

<template>
  <SelectFilter
    v-model="choice"
    :label="$t('calendar.campus')"
    :all="$t('calendar.allCampuses')"
    :choices="choices"
  />
</template>

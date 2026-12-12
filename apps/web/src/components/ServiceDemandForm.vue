<script setup lang="ts">
import { ref } from "vue";
import type { Position, Service } from "../types";

/** Sets how many positions of a service an event needs. */
const props = defineProps<{
  catalog: Service[];
  positions: Position[];
  busy: boolean;
}>();
const emit = defineEmits<{ save: [serviceId: string, count: number] }>();
const serviceId = ref("");
const count = ref(1);

function changeService() {
  count.value =
    props.positions.filter(
      (position) => position.service.id === serviceId.value,
    ).length || 1;
}
</script>

<template>
  <section class="panel stack">
    <h2>{{ $t("service.demand") }}</h2>
    <form class="stack" @submit.prevent="emit('save', serviceId, count)">
      <div class="fields">
        <label class="field"
          >{{ $t("service.service") }}
          <select v-model="serviceId" required @change="changeService">
            <option value="">{{ $t("common.choose") }}</option>
            <option
              v-for="service in catalog"
              :key="service.id"
              :value="service.id"
            >
              {{ service.name }}
            </option>
          </select>
        </label>
        <label class="field"
          >{{ $t("service.count") }}
          <input v-model.number="count" type="number" min="0" max="50" required
        /></label>
      </div>
      <div>
        <q-btn
          type="submit"
          color="primary"
          no-caps
          :label="$t('common.save')"
          :disable="busy"
        />
      </div>
    </form>
  </section>
</template>

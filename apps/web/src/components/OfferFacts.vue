<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { formatDay, formatDayRange } from "../date";
import type { PublicOffer, PublicProfile } from "../types";

const props = defineProps<{
  offer: Omit<PublicOffer, "description" | keyof PublicProfile>;
}>();
const { t } = useI18n();

const ages = computed(() => {
  const { minAge: min, maxAge: max } = props.offer;
  if (min !== null && max !== null)
    return t("registrations.ageBetween", { min, max });
  if (min !== null) return t("registrations.ageFrom", { min });
  return max === null ? "" : t("registrations.ageTo", { max });
});
const note = computed(() => {
  const { open, approval, freePlaces } = props.offer;
  if (!open) return "registrations.closed";
  if (approval === "MANUAL") return "registrations.manual";
  return freePlaces ? "" : "registrations.full";
});
</script>

<template>
  <dl class="gp-dl">
    <div>
      <dt>{{ $t("offers.period") }}</dt>
      <dd>{{ formatDayRange(offer.startsOn, offer.endsOn) }}</dd>
    </div>
    <div>
      <dt>{{ $t("offers.deadline") }}</dt>
      <dd>{{ formatDay(offer.deadline) }}</dd>
    </div>
    <div v-if="offer.open">
      <dt>{{ $t("registrations.freePlaces") }}</dt>
      <dd>{{ offer.freePlaces }}</dd>
    </div>
    <div v-if="ages">
      <dt>{{ $t("registrations.ages") }}</dt>
      <dd>{{ ages }}</dd>
    </div>
  </dl>
  <p v-if="note" class="muted">{{ $t(note) }}</p>
</template>

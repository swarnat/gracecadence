<script setup lang="ts">
import type { BookingView } from "../types";

/** What a booking is for and who asked, as far as the server tells. */
defineProps<{ booking: BookingView }>();
</script>

<template>
  <div v-if="booking.occasion || booking.requestedBy" class="occasion">
    <p v-if="booking.occasion">
      {{ booking.occasion.title
      }}<template v-if="booking.occasion.groupName">
        · {{ booking.occasion.groupName }}</template
      >
    </p>
    <p v-if="booking.requestedBy" class="muted">
      {{ $t("resources.requestedBy", { name: booking.requestedBy }) }}
    </p>
  </div>
</template>

<style scoped>
.occasion {
  overflow-wrap: anywhere;
}
</style>

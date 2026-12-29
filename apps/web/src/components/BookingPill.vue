<script setup lang="ts">
import type { BookingView } from "../types";

/** The state of a resource booking. */
defineProps<{ status: BookingView["status"] }>();
</script>

<template>
  <span class="pill" :class="status === 'CONFIRMED' ? 'ACCEPTED' : status">{{
    $t("resources." + status)
  }}</span>
</template>

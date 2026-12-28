<script setup lang="ts">
/** A button that shows an icon; the label is its name and tooltip. */
defineProps<{ icon: keyof typeof paths; label: string; disabled?: boolean }>();
</script>

<script lang="ts">
const eye = "M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z";
const paths = {
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  visible: eye + "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  hidden: eye + "M4 20 20 4",
  remove: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
};
</script>

<template>
  <q-btn
    flat
    dense
    class="icon-button"
    :title="label"
    :aria-label="label"
    :disable="disabled"
  >
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path :d="paths[icon]" />
    </svg>
  </q-btn>
</template>

<style scoped>
.icon-button {
  min-width: 40px;
  min-height: 40px;
}
</style>

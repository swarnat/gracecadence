<script setup lang="ts">
/** Only programs that fill in every field find this one. */
const website = defineModel<string>({ required: true });
</script>

<template>
  <div class="trap" aria-hidden="true">
    <label
      >{{ $t("guest.website") }}
      <input
        v-model="website"
        name="website"
        tabindex="-1"
        autocomplete="off"
      />
    </label>
  </div>
</template>

<style scoped>
.trap {
  position: absolute;
  left: -10000px;
}
</style>

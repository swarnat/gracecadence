<script setup lang="ts">
defineProps<{ title: string; summary?: string; detail?: boolean }>();
</script>

<template>
  <header class="gp-pagehead">
    <div>
      <div v-if="$slots.breadcrumb" class="gp-pagehead__crumb">
        <slot name="breadcrumb" />
      </div>
      <h1
        class="gp-pagehead__title"
        :class="{ 'gp-pagehead__title--detail': detail }"
      >
        {{ title }}
      </h1>
      <p v-if="summary" class="gp-pagehead__sub">{{ summary }}</p>
    </div>
    <div v-if="$slots.default" class="gp-pagehead__actions"><slot /></div>
  </header>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useRoute } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PublicContactLink from "../components/public/PublicContactLink.vue";
import PublicGroupFacts from "../components/public/PublicGroupFacts.vue";
import PublicImage from "../components/public/PublicImage.vue";
import { publicAreas } from "../public-areas";
import { useTask } from "../task";
import type { PublicGroup } from "../types";

const id = String(useRoute().params.id);
const { run, error, busy } = useTask();
const group = ref<PublicGroup>();
void run(async () => {
  group.value = await result(
    api.GET("/api/public/groups/{id}", { params: { path: { id } } }),
  );
});
</script>

<template>
  <div class="stack">
    <RouterLink :to="publicAreas.offers">{{
      $t("offers.public.all")
    }}</RouterLink>
    <Feedback :error="error" :busy="busy" />
    <template v-if="group">
      <div>
        <h1>{{ group.name }}</h1>
        <p class="muted">{{ group.type }}</p>
      </div>
      <section class="panel stack" :aria-label="group.name">
        <PublicImage v-if="group.image" :image="group.image" />
        <p v-if="group.description" class="description">
          {{ group.description }}
        </p>
        <PublicGroupFacts :group="group" />
        <PublicContactLink :contact="group.contact" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.description {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>

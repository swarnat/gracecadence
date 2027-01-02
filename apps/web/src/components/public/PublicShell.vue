<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { publicAreas } from "../../public-areas";
import { usePublicFrame } from "../../public-frame";
import { useSession } from "../../session";

/** Frame of every page that works without signing in. */
const route = useRoute();
const session = useSession();
const frame = usePublicFrame();
const home = "/oeffentlich";
const areas = computed(() =>
  route.path.startsWith(home) ? (frame.value?.areas ?? []) : [],
);
const links = computed(() =>
  (["imprint", "privacy"] as const).flatMap((key) => {
    const href = frame.value?.[`${key}Url`];
    return href ? [{ key, href }] : [];
  }),
);
</script>

<template>
  <div class="public-shell">
    <div class="public-brand">
      <img src="/icon-192.png" width="34" height="34" alt="" />
      <RouterLink v-if="areas.length" :to="home">{{
        frame?.parish
      }}</RouterLink>
      <span v-else>{{ frame?.parish ?? $t("app") }}</span>
    </div>
    <nav
      v-if="areas.length"
      class="actions"
      :aria-label="$t('publicPages.nav')"
    >
      <RouterLink :to="home" exact-active-class="active">{{
        $t("publicPages.home")
      }}</RouterLink>
      <RouterLink
        v-for="area in areas"
        :key="area"
        :to="publicAreas[area]"
        active-class="active"
        >{{ $t("publicPages.areas." + area) }}</RouterLink
      >
    </nav>
    <main><RouterView :key="route.fullPath" /></main>
    <footer>
      <p v-if="links.length" class="links">
        <a
          v-for="{ key, href } in links"
          :key="key"
          :href="href"
          rel="noopener"
          >{{ $t("publicPages." + key) }}</a
        >
      </p>
      {{ $t(session.health ? "health.ok" : "health.unavailable") }}
    </footer>
  </div>
</template>

<style scoped>
.active {
  color: var(--text);
  font-weight: 600;
}
.links {
  display: flex;
  justify-content: center;
  gap: var(--space-4);
  margin-bottom: var(--space-2);
}
</style>

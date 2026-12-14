<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { useSession } from "../../session";
import type { AdminArea } from "./areas";
import { useAdminStore } from "./store";

const props = defineProps<{ area: AdminArea }>();
const { t } = useI18n();
const session = useSession();
const store = useAdminStore();

/** Where to fix the warning of the open area, if anywhere. */
const fix = computed(() => {
  const key = props.area.key;
  if (key === "eventgruppen" && store.campusesWithoutVenue.length)
    return { to: "/verwaltung/orte", area: t("admin.rooms") };
  if (key !== "dienste") return undefined;
  if (!store.teams.length && session.has("group.read"))
    return { to: "/gruppen", area: t("nav.groups") };
  return store.categories.length
    ? undefined
    : { to: "/verwaltung/dienstkategorien", area: t("admin.categories") };
});
</script>

<template>
  <div v-if="area.warning" class="admin-warning" role="note">
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path
        d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
      />
      <path d="M12 9v4M12 17h.01" />
    </svg>
    <span>
      {{ area.warning }}
      <RouterLink v-if="fix" :to="fix.to">{{
        $t("admin.goTo", { area: fix.area })
      }}</RouterLink>
    </span>
  </div>
</template>

<style scoped>
.admin-warning {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-lg);
  background: var(--warning-soft);
  color: var(--text);
}
.admin-warning svg {
  flex: none;
  color: var(--warning);
}
.admin-warning a {
  margin-left: var(--space-1);
  font-weight: 600;
}
</style>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useRoute } from "vue-router";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";
import { useSession } from "../session";
import { useTask } from "../task";
import AdminWarning from "./admin/AdminWarning.vue";
import { adminAreaViews, menuResources, useAdminAreas } from "./admin/areas";
import { useAdminStore } from "./admin/store";

const route = useRoute();
const session = useSession();
const store = useAdminStore();
const { run, error, busy } = useTask();
void run(() => store.ensure(...menuResources).then(() => undefined));

const visibleAreas = useAdminAreas();
/** The path names the area; `?bereich=` keeps older links working. */
const current = computed(() => {
  // An absent optional param is "", so fall back with || rather than ??.
  const requested = route.params.area || route.query.bereich;
  return (
    visibleAreas.value.find((area) => area.key === requested) ??
    visibleAreas.value[0]
  );
});
const view = computed(() => current.value && adminAreaViews[current.value.key]);

const areaNav = ref<HTMLElement>();
watch(
  () => current.value?.key,
  async () => {
    await nextTick();
    // On narrow screens the areas form a scrolling row; keep the open one visible.
    areaNav.value
      ?.querySelector(".current")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  },
  { immediate: true },
);
</script>

<template>
  <PageHeading :title="$t('admin.title')" :summary="$t('admin.summary')" />
  <div class="admin-layout">
    <nav ref="areaNav" class="admin-areas" :aria-label="$t('admin.areas')">
      <RouterLink
        v-for="area in visibleAreas"
        :key="area.key"
        :to="'/verwaltung/' + area.key"
        :aria-current="area.key === current?.key ? 'page' : undefined"
        :class="{ current: area.key === current?.key }"
      >
        <span class="admin-areas__label">{{ area.label }}</span>
        <svg
          v-if="area.warning"
          class="warn-icon"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          role="img"
          :aria-label="$t('admin.needsAttention')"
        >
          <title>{{ area.warning }}</title>
          <path
            d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
          />
          <path d="M12 9v4M12 17h.01" />
        </svg>
        <span v-if="area.count !== undefined" class="admin-areas__count">{{
          area.count
        }}</span>
      </RouterLink>
      <RouterLink
        v-if="session.can('settings.manage')"
        to="/verwaltung/veranstaltungstypen"
      >
        <span class="admin-areas__label">{{ $t("admin.eventTypes") }}</span>
      </RouterLink>
    </nav>
    <section
      v-if="current && view"
      class="panel stack admin-area"
      aria-labelledby="admin-area-title"
    >
      <header class="admin-area__head">
        <h2 id="admin-area-title">
          {{
            current.key === "allgemein" ? $t("admin.settings") : current.label
          }}
        </h2>
        <p class="muted small">{{ $t("admin.about." + current.key) }}</p>
      </header>
      <Feedback :error="error" :busy="busy" />
      <AdminWarning :area="current" />
      <component :is="view.component" :key="current.key" v-bind="view.props" />
    </section>
  </div>
</template>

<style scoped>
.admin-layout {
  display: grid;
  grid-template-columns: 232px minmax(0, 1fr);
  gap: var(--space-6);
  align-items: start;
}
.admin-areas {
  position: sticky;
  top: var(--space-4);
  display: grid;
  gap: var(--space-1);
}
.admin-areas a {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 36px;
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  color: var(--text);
  font: var(--type-body);
  font-weight: 500;
  text-decoration: none;
}
.admin-areas a:hover {
  background: var(--surface-2);
}
.admin-areas a.current {
  background: var(--primary-soft);
  color: var(--primary-hover);
  font-weight: 600;
}
.admin-areas__label {
  flex: 1;
  min-width: 0;
}
.admin-areas__count {
  font: var(--type-caption);
  font-weight: 400;
  color: var(--text-3);
}
.warn-icon {
  flex: none;
  color: var(--warning);
}
.admin-area__head {
  display: grid;
  gap: var(--space-1);
}
.admin-area :deep(.admin-row) {
  padding-block: var(--space-1);
  border-top: 1px solid var(--line);
}
@media (max-width: 820px) {
  .admin-layout {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
  }
  .admin-areas {
    position: static;
    display: flex;
    overflow-x: auto;
    gap: var(--space-1);
    padding-bottom: var(--space-1);
    border-bottom: 1px solid var(--line);
  }
  .admin-areas a {
    flex: none;
    white-space: nowrap;
  }
}
</style>

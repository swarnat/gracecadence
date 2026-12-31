<script setup lang="ts">
import { matNotifications } from "@quasar/extras/material-icons";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, result } from "./api";
import { formatToday } from "./date";
import { useLatest } from "./latest";
import { enabled, navGroups, navLinks } from "./navigation";
import { openTasksInterval, useOpenTasks } from "./open-tasks";
import ConfirmDialog from "./components/ConfirmDialog.vue";
import WaitingCount from "./components/WaitingCount.vue";
import { unsubscribeDevice } from "./push";
import { useSession } from "./session";
import { useTask } from "./task";

const session = useSession();
const openTasks = useOpenTasks();
const router = useRouter();
const route = useRoute();
const drawer = ref(false);
const parish = computed(() => session.parishName);
const { run, error } = useTask();
const groups = computed(() =>
  session.bootstrap !== "ready" || session.actor?.secondFactorMissing
    ? []
    : navGroups
        .map((group) => ({
          group,
          links: navLinks.filter(
            (link) =>
              enabled(session, link.to) &&
              link.group === group &&
              link.show(session),
          ),
        }))
        .filter((entry) => entry.links.length > 0),
);
const initials = computed(() =>
  (session.actor?.name ?? "")
    .split(/[\s,]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join(""),
);
// Recomputed on navigation so a tab left open overnight shows the new day.
const today = computed(() => route.path && formatToday());
const publicPage = computed(() => route.meta.public === true);
const permittedPage = computed(() =>
  route.matched.every((record) => enabled(session, record.path)),
);

const parishName = useLatest((signal) =>
  result(api.GET("/api/directory", { signal }))
    .then((data) => data.settings.name)
    .catch(() => ""),
);
watch(
  () => !session.actor?.secondFactorMissing && session.actor?.personId,
  async (id) => {
    if (!id) {
      parishName.abort();
      session.parishName = "";
      return;
    }
    const name = await parishName.run();
    if (name !== undefined) session.parishName = name;
  },
  { immediate: true },
);

watch(
  () => route.path,
  () => {
    drawer.value = false;
  },
);
onMounted(() => session.checkHealth());

/**
 * Whose requests the menu counts; empty as long as there is no menu. The name
 * tells simulated people apart, who all share one id.
 */
const tasksOf = computed(() =>
  groups.value.length
    ? session.actor?.personId + ":" + session.actor?.name
    : "",
);
watch(
  [tasksOf, () => route.path],
  ([person], [previous]) => {
    if (person !== previous) openTasks.clear();
    if (person) void openTasks.refresh();
  },
  { immediate: true },
);
const timer = setInterval(() => {
  if (tasksOf.value && !document.hidden) void openTasks.refresh();
}, openTasksInterval);
onUnmounted(() => clearInterval(timer));

function retrySession() {
  return run(async () => {
    if (!(await session.prepare())) return;
    if (!session.actor) {
      await router.replace({
        path: "/anmelden",
        query: { weiter: route.fullPath },
      });
      return;
    }
    await router.replace({
      path: route.path,
      query: route.query,
      hash: route.hash,
      force: true,
    });
  });
}

function logout() {
  return run(async () => {
    await unsubscribeDevice().catch(() => undefined);
    await session.logout();
    await router.push("/anmelden");
  });
}

function stop() {
  return run(async () => {
    await session.simulate("");
    await router.push("/rechte");
  });
}
</script>

<template>
  <div v-if="publicPage" class="public-shell">
    <div class="public-brand">
      <img src="/icon-192.png" width="34" height="34" alt="" /><span>{{
        $t("app")
      }}</span>
    </div>
    <main><RouterView :key="route.fullPath" /></main>
    <footer>
      {{ $t(session.health ? "health.ok" : "health.unavailable") }}
    </footer>
  </div>
  <div v-else class="shell">
    <aside :class="{ expanded: drawer }" class="sidebar">
      <RouterLink class="brand" to="/">
        <img src="/icon-192.png" width="32" height="32" alt="" />
        <div>
          <strong>{{ $t("app") }}</strong><small v-if="parish">{{
            parish
          }}</small>
        </div>
      </RouterLink>
      <nav :aria-label="$t('nav.title')">
        <div
          v-for="entry in groups"
          :key="entry.group"
          class="nav-group"
          role="group"
          :aria-labelledby="'nav-' + entry.group"
        >
          <span :id="'nav-' + entry.group" class="nav-group__title">{{
            $t("nav." + entry.group + "_group")
          }}</span>
          <RouterLink v-for="link in entry.links" :key="link.to" :to="link.to">
            <span class="nav-glyph" aria-hidden="true">{{ link.glyph }}</span>{{
              $t(link.label)
            }}<WaitingCount
              v-if="link.waiting"
              :count="link.waiting(openTasks)"
            />
          </RouterLink>
        </div>
      </nav>
      <div class="sidebar-bottom">
        <RouterLink v-if="session.actor" to="/konto" class="person">
          <span class="avatar" aria-hidden="true">{{ initials }}</span>
          <span
            >{{ session.actor.name
            }}<small>{{ $t("nav.account") }}</small></span
          >
        </RouterLink>
        <q-btn
          v-if="session.actor"
          flat
          no-caps
          :label="$t('auth.logout')"
          @click="logout"
        />
      </div>
    </aside>
    <button
      v-if="drawer"
      type="button"
      class="veil"
      :aria-label="$t('common.close')"
      @click="drawer = false"
    ></button>
    <div class="shell-main">
      <header class="topbar">
        <q-btn
          class="mobile-menu"
          flat
          no-caps
          :aria-expanded="drawer"
          :label="$t('nav.title')"
          @click="drawer = !drawer"
          ><WaitingCount :count="openTasks.total"
        /></q-btn>
        <span>{{ parish || $t("app") }}</span>
        <span class="today">{{ today }}</span>
        <RouterLink
          v-if="groups.length"
          class="bell"
          to="/benachrichtigungen"
          :title="$t('notifications.title')"
          :aria-label="
            $t('notifications.unread', { count: openTasks.notifications })
          "
        >
          <q-icon :name="matNotifications" size="sm" aria-hidden="true" />
          <span v-if="openTasks.notifications" class="bell__count">{{
            openTasks.notifications
          }}</span>
        </RouterLink>
      </header>
      <div v-if="session.readOnly" class="simulation-bar">
        {{ $t("access.simulating", { name: session.actor?.name }) }}
        <q-btn flat no-caps :label="$t('access.stop')" @click="stop" />
      </div>
      <main class="main">
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <section v-if="session.bootstrap !== 'ready'" class="panel stack">
          <p :role="session.bootstrap === 'error' ? 'alert' : 'status'">
            {{
              $t(
                session.bootstrap === "loading"
                  ? "shell.loading"
                  : "shell.bootstrapFailed",
              )
            }}
          </p>
          <q-btn
            outline
            no-caps
            :loading="session.bootstrap === 'loading'"
            :label="$t('shell.retry')"
            @click="retrySession"
          />
        </section>
        <RouterView
          v-else-if="session.actor && permittedPage"
          :key="
            route.path + ':' + session.actor?.personId + ':' + session.readOnly
          "
        />
      </main>
    </div>
  </div>
  <ConfirmDialog />
</template>

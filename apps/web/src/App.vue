<script setup lang="ts">
import {
  documentPermissions,
  eventGroupPermissions,
  songReadPermissions,
} from "@gemeinde/shared";
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, result } from "./api";
import { useSession } from "./session";
import { useTask } from "./task";

const session = useSession();
const router = useRouter();
const route = useRoute();
const drawer = ref(false);
const parish = computed(() => session.parishName);
const { run, error } = useTask();
const links = computed(() => [
  {
    to: "/kalender",
    label: "nav.calendar",
    glyph: "▦",
    show:
      session.has("calendar.read") ||
      session.has("event.read") ||
      session.has("event.edit") ||
      session.has("event.data.read") ||
      session.has("event.data.edit"),
  },
  {
    to: "/eventgruppen",
    label: "nav.eventGroups",
    glyph: "▧",
    show: eventGroupPermissions.some((permission) => session.has(permission)),
  },
  {
    to: "/dienstplan",
    label: "nav.plan",
    glyph: "▤",
    show: session.has("service.read") || session.has("service.assign"),
  },
  { to: "/meine-dienste", label: "nav.mine", glyph: "✓", show: true },
  {
    to: "/ressourcen",
    label: "nav.resources",
    glyph: "□",
    show:
      session.has("resource.read") ||
      session.has("resource.manage") ||
      session.has("resource.book") ||
      session.has("resource.approve"),
  },
  {
    to: "/personen",
    label: "nav.people",
    glyph: "○",
    show: session.has("person.read"),
  },
  {
    to: "/gruppen",
    label: "nav.groups",
    glyph: "◎",
    show: session.has("group.read"),
  },
  {
    to: "/nachrichten",
    label: "nav.mail",
    glyph: "✉",
    show: session.has("mail.send") || session.has("mail.template.manage"),
  },
  {
    to: "/dokumente",
    label: "nav.documents",
    glyph: "▧",
    show: documentPermissions.some((permission) => session.can(permission)),
  },
  {
    to: "/lieder",
    label: "nav.songs",
    glyph: "♫",
    show: songReadPermissions.some((permission) => session.can(permission)),
  },
  {
    to: "/verwaltung",
    label: "nav.admin",
    glyph: "⚙",
    show: [
      "settings.manage",
      "group.type.manage",
      "eventGroup.manage",
      "venue.manage",
      "service.manage",
      "audit.read",
    ].some((p) => session.actor?.rights.some((r) => r.permission === p)),
  },
  {
    to: "/rechte",
    label: "nav.access",
    glyph: "◇",
    show: session.has("access.manage") || session.has("access.simulate"),
  },
  { to: "/konto", label: "nav.account", glyph: "◉", show: true },
]);
const publicPage = computed(() => route.meta.public === true);

watch(
  () => session.actor?.personId,
  async (id, _, onCleanup) => {
    const abort = new AbortController();
    onCleanup(() => abort.abort());
    if (id) {
      const name = await result(api.GET("/api/directory"))
        .then((data) => data.settings.name)
        .catch(() => "");
      if (!abort.signal.aborted) session.parishName = name;
    } else session.parishName = "";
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

function retrySession() {
  return run(async () => {
    await session.load();
    if (!session.actor)
      await router.replace({
        path: "/anmelden",
        query: { weiter: route.fullPath },
      });
  });
}

function logout() {
  return run(async () => {
    await session.logout();
    await router.push("/anmelden");
  });
}

function stop() {
  return run(async () => {
    await session.simulation("");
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
        <img src="/icon-192.png" width="42" height="42" alt="" />
        <div>
          <strong>{{ $t("app") }}</strong><small v-if="parish">{{
            parish
          }}</small>
        </div>
      </RouterLink>
      <nav :aria-label="$t('nav.title')">
        <RouterLink
          v-for="link in links.filter((item) => item.show)"
          :key="link.to"
          :to="link.to"
        >
          <span class="nav-glyph" aria-hidden="true">{{ link.glyph }}</span>{{
            $t(link.label)
          }}
        </RouterLink>
      </nav>
      <div class="sidebar-bottom">
        <span v-if="session.actor">{{ session.actor.name }}</span>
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
        />
        <span>{{ parish || $t("app") }}</span>
        <span class="today">{{
          new Intl.DateTimeFormat("de-DE", {
            dateStyle: "full",
            timeZone: "Europe/Berlin",
          }).format(new Date())
        }}</span>
      </header>
      <div v-if="session.actor?.simulation" class="simulation-bar">
        {{ $t("access.simulating", { name: session.actor.name }) }}
        <q-btn flat no-caps :label="$t('access.stop')" @click="stop" />
      </div>
      <main class="main">
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <section v-if="!session.loaded" class="panel stack">
          <p>Die Sitzung konnte gerade nicht geprüft werden.</p>
          <q-btn
            outline
            no-caps
            label="Erneut versuchen"
            @click="retrySession"
          />
        </section>
        <RouterView
          v-else-if="session.actor"
          :key="
            route.path +
            ':' +
            session.actor?.personId +
            ':' +
            session.actor?.simulation
          "
        />
      </main>
    </div>
  </div>
</template>

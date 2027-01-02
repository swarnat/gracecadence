import { createApp } from "vue";
import { createPinia } from "pinia";
import {
  QBtn,
  QBtnToggle,
  QCard,
  QDialog,
  QIcon,
  QItem,
  QItemSection,
  QLinearProgress,
  QSelect,
  Quasar,
} from "quasar";
import quasarDe from "quasar/lang/de";
import "quasar/dist/quasar.css";
import "@fontsource-variable/inter";
import { createRouter, createWebHistory } from "vue-router";
import App from "./App.vue";
import { enabled } from "./navigation";
import { api } from "./api";
import { i18n } from "./i18n";
import { adminAreaKeys } from "./pages/admin/keys";
import { useSession } from "./session";
import "../../../docs/design-system/tokens.css";
import "../../../docs/design-system/components/bundle.css";
import "./style.css";

const pinia = createPinia();
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", redirect: "/kalender" },
    {
      path: "/anmelden",
      component: () => import("./pages/AuthPage.vue"),
      meta: { public: true, screen: "login" },
    },
    {
      path: "/passwort",
      component: () => import("./pages/AuthPage.vue"),
      meta: { public: true, screen: "reset" },
    },
    {
      path: "/einladung",
      component: () => import("./pages/AuthPage.vue"),
      meta: { public: true, screen: "invitation" },
    },
    {
      path: "/dienst-antwort",
      component: () => import("./pages/MyServices.vue"),
      meta: { public: true, response: true },
    },
    {
      path: "/tausch-antwort",
      component: () => import("./pages/SwapAnswerPage.vue"),
      meta: { public: true },
    },
    {
      path: "/anmeldung-ohne-konto",
      component: () => import("./pages/GuestRegistrationPage.vue"),
      meta: { public: true },
    },
    {
      path: "/oeffentlich",
      component: () => import("./pages/PublicHomePage.vue"),
      meta: { public: true },
    },
    {
      path: "/oeffentlich/termine",
      component: () => import("./pages/PublicEventsPage.vue"),
      meta: { public: true },
    },
    {
      path: "/oeffentlich/termine/:id",
      component: () => import("./pages/PublicEventPage.vue"),
      meta: { public: true },
    },
    {
      path: "/oeffentlich/angebote",
      component: () => import("./pages/PublicOffersPage.vue"),
      meta: { public: true },
    },
    {
      path: "/oeffentlich/angebote/:id",
      component: () => import("./pages/PublicOfferPage.vue"),
      meta: { public: true },
    },
    {
      path: "/oeffentlich/gruppen/:id",
      component: () => import("./pages/PublicGroupPage.vue"),
      meta: { public: true },
    },
    {
      path: "/oeffentlich/newsletter",
      component: () => import("./pages/PublicNewslettersPage.vue"),
      meta: { public: true },
    },
    {
      path: "/oeffentlich/newsletter/abo",
      component: () => import("./pages/NewsletterSubscriptionPage.vue"),
      meta: { public: true },
    },
    {
      path: "/oeffentlich/kontakt",
      component: () => import("./pages/PublicContactPage.vue"),
      meta: { public: true },
    },
    // Other websites show these two, so they have neither menu nor sign-in.
    {
      path: "/einbetten/termine",
      component: () => import("./pages/PublicEventsPage.vue"),
      props: { embedded: true },
      meta: { public: true, frameless: true },
    },
    {
      path: "/einbetten/angebote",
      component: () => import("./pages/PublicOffersPage.vue"),
      props: { embedded: true },
      meta: { public: true, frameless: true },
    },
    {
      path: "/bildschirm",
      component: () => import("./pages/ScreenPage.vue"),
      meta: { public: true, frameless: true },
    },
    { path: "/kalender", component: () => import("./pages/Calendar.vue") },
    {
      path: "/events/:id/ablaufplan",
      component: () => import("./pages/AgendaPage.vue"),
    },
    { path: "/events/:id", component: () => import("./pages/EventPage.vue") },
    { path: "/dienstplan", component: () => import("./pages/ServicePlan.vue") },
    {
      path: "/ressourcen",
      component: () => import("./pages/ResourcesPage.vue"),
    },
    {
      path: "/meine-dienste",
      component: () => import("./pages/MyServices.vue"),
    },
    { path: "/personen", component: () => import("./pages/PeopleList.vue") },
    {
      path: "/personen/:id",
      component: () => import("./pages/PersonPage.vue"),
    },
    {
      path: "/personen/:id/auskunft",
      component: () => import("./pages/DisclosurePage.vue"),
    },
    { path: "/beitraege", component: () => import("./pages/PostsPage.vue") },
    { path: "/bilder", component: () => import("./pages/ImagesPage.vue") },
    { path: "/beitraege/:id", component: () => import("./pages/PostPage.vue") },
    {
      path: "/aufgaben",
      component: () => import("./pages/FollowUpsPage.vue"),
    },
    { path: "/wiki", component: () => import("./pages/WikiPage.vue") },
    {
      path: "/wiki/:id",
      component: () => import("./pages/WikiArticlePage.vue"),
    },
    {
      path: "/benachrichtigungen",
      component: () => import("./pages/NotificationsPage.vue"),
    },
    { path: "/gruppen", component: () => import("./pages/GroupsPage.vue") },
    {
      path: "/anmeldungen",
      component: () => import("./pages/RegistrationsPage.vue"),
    },
    { path: "/angebote", component: () => import("./pages/OffersPage.vue") },
    {
      path: "/angebote/:id",
      component: () => import("./pages/OfferPage.vue"),
    },
    {
      path: "/verwaltung/:area(" + adminAreaKeys.join("|") + ")?",
      component: () => import("./pages/AdminPage.vue"),
    },
    {
      path: "/verwaltung/veranstaltungstypen",
      component: () => import("./pages/EventTypesPage.vue"),
    },
    {
      path: "/auswertungen",
      component: () => import("./pages/ReportsPage.vue"),
    },
    { path: "/rechte", component: () => import("./pages/AccessPage.vue") },
    { path: "/nachrichten", component: () => import("./pages/MailPage.vue") },
    {
      path: "/dokumente",
      component: () => import("./pages/DocumentsPage.vue"),
    },
    {
      path: "/abkuendigungen",
      component: () => import("./pages/AnnouncementsPage.vue"),
    },
    { path: "/lieder", component: () => import("./pages/SongsPage.vue") },
    {
      path: "/eventgruppen",
      component: () => import("./pages/EventGroupsPage.vue"),
    },
    {
      path: "/eventgruppen/:id",
      component: () => import("./pages/EventGroupPage.vue"),
    },
    { path: "/konto", component: () => import("./pages/AccountPage.vue") },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
});
const session = useSession(pinia);
router.beforeEach(async (to) => {
  if (to.meta.public) return true;
  const permitted = () =>
    to.matched.every((record) => enabled(session, record.path)) || "/kalender";
  try {
    if (session.bootstrap !== "ready" || !session.modules) {
      if (!(await session.prepare())) return false;
    }
    if (!session.actor)
      return { path: "/anmelden", query: { weiter: to.fullPath } };
    if (session.actor.secondFactorMissing && to.path !== "/konto")
      return "/konto";
  } catch {
    // Keep the destination while the shell offers prerequisite recovery.
    return true;
  }
  return permitted();
});

const requestEpochs = new WeakMap<Request, number>();
api.use({
  onRequest({ request }) {
    requestEpochs.set(request, session.epoch);
  },
  onResponse({ request, response, schemaPath }) {
    if (
      response.status !== 401 ||
      schemaPath.startsWith("/api/auth/") ||
      schemaPath === "/api/features" ||
      !session.rejectUnauthorized(requestEpochs.get(request))
    )
      return;
    const route = router.currentRoute.value;
    if (!route.meta.public)
      void router.replace({
        path: "/anmelden",
        query: { weiter: route.fullPath },
      });
  },
});

createApp(App)
  .use(pinia)
  .use(i18n)
  .use(Quasar, {
    components: {
      QBtn,
      QBtnToggle,
      QCard,
      QDialog,
      QIcon,
      QItem,
      QItemSection,
      QLinearProgress,
      QSelect,
    },
    lang: quasarDe,
  })
  .use(router)
  .mount("#app");
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  });
}

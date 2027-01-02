import { computed, defineAsyncComponent, type Component } from "vue";
import { useI18n } from "vue-i18n";
import { mayManageScreens } from "../../navigation";
import { useSession } from "../../session";
import type { AdminAreaKey } from "./keys";
import { active, manage, useAdminStore, type AdminResource } from "./store";

export type AdminArea = {
  key: AdminAreaKey;
  label: string;
  show: boolean;
  count?: number;
  /** What needs checking; shown as icon in the menu and as hint in the area. */
  warning?: string;
};

const named = () => import("./AdminNamed.vue");
/** Lazy component per area with its props; each loads only its own data. */
export const adminAreaViews: Record<
  AdminAreaKey,
  { component: Component; props?: Record<string, string> }
> = {
  allgemein: {
    component: defineAsyncComponent(() => import("./AdminGeneral.vue")),
  },
  standorte: {
    component: defineAsyncComponent(named),
    props: { resource: "campuses" },
  },
  orte: { component: defineAsyncComponent(() => import("./AdminVenues.vue")) },
  eventgruppen: {
    component: defineAsyncComponent(() => import("./AdminEventGroups.vue")),
  },
  dienstkategorien: {
    component: defineAsyncComponent(named),
    props: { resource: "service-categories" },
  },
  dienste: {
    component: defineAsyncComponent(() => import("./AdminServices.vue")),
  },
  benutzergruppen: {
    component: defineAsyncComponent(() => import("./AdminUserGroups.vue")),
  },
  gruppentypen: {
    component: defineAsyncComponent(() => import("./AdminGroupTypes.vue")),
  },
  personenstatus: {
    component: defineAsyncComponent(named),
    props: { resource: "person-statuses" },
  },
  kennzahlen: {
    component: defineAsyncComponent(() => import("./AdminFactKinds.vue")),
  },
  kontakt: {
    component: defineAsyncComponent(() => import("./AdminContact.vue")),
  },
  einbettung: {
    component: defineAsyncComponent(() => import("./AdminEmbedding.vue")),
  },
  bildschirme: {
    component: defineAsyncComponent(() => import("./AdminScreens.vue")),
  },
  routinen: {
    component: defineAsyncComponent(() => import("./AdminRoutines.vue")),
  },
  newsletter: {
    component: defineAsyncComponent(() => import("./AdminNewsletters.vue")),
  },
  audit: { component: defineAsyncComponent(() => import("./AdminAudit.vue")) },
};

/** Resources the area menu needs for its counts and warnings. */
export const menuResources: AdminResource[] = [
  "directory",
  "mailFailures",
  "groupTypes",
  "venues",
  "eventGroups",
  "services",
  "groups",
  "campuses",
  "person-statuses",
  "service-categories",
];

function useWarnings() {
  const { t } = useI18n();
  const session = useSession();
  const store = useAdminStore();
  function eventGroups() {
    if (!store.eventCampuses.length) return undefined;
    if (!active(store.visibleEventGroups).length)
      return t("admin.warn.eventGroup");
    if (!store.campusesWithoutVenue.length) return undefined;
    return t("admin.warn.eventGroupVenue", {
      campuses: store.campusesWithoutVenue
        .map((campus) => campus.name)
        .join(", "),
    });
  }
  function services() {
    if (!session.can(manage.service)) return undefined;
    if (!store.teams.length) return t("admin.warn.team");
    if (!store.categories.length) return t("admin.warn.category");
    return store.services.length ? undefined : t("admin.warn.service");
  }
  const when = (condition: unknown, key: string) =>
    condition ? t(key) : undefined;
  return {
    mail: () =>
      store.mailFailures
        ? t("admin.warn.mail", { count: store.mailFailures })
        : undefined,
    campuses: () =>
      when(!active(store.names.campuses).length, "admin.warn.campus"),
    venues: () =>
      when(
        store.venueCampuses.length && !active(store.visibleVenues).length,
        "admin.warn.venue",
      ),
    eventGroups,
    categories: () => when(!store.categories.length, "admin.warn.category"),
    services,
    groupTypes: () =>
      when(
        !store.groupTypes.some((item) => item.purpose === "TEAM"),
        "admin.warn.teamType",
      ),
  };
}

/** Areas without a count or a warning. */
function usePlainAreas() {
  const { t } = useI18n();
  const session = useSession();
  return (): AdminArea[] => [
    {
      key: "kennzahlen",
      label: t("facts.title"),
      show: session.has(manage.settings),
    },
    {
      key: "kontakt",
      label: t("contact.admin"),
      show: session.has(manage.settings),
    },
    {
      key: "einbettung",
      label: t("embedding.title"),
      show: session.has(manage.settings),
    },
    {
      key: "bildschirme",
      label: t("screens.title"),
      show: mayManageScreens(session),
    },
    {
      key: "routinen",
      label: t("routines.title"),
      show: session.has("routine.manage"),
    },
    {
      key: "newsletter",
      label: t("newsletters.title"),
      show: session.has("newsletter.manage"),
    },
    {
      key: "audit",
      label: t("admin.audit"),
      show: session.has("audit.read") && session.can("person.read", {}, 5),
    },
  ];
}

/** Areas of the administration with visibility, counts and warnings. */
export function useAdminAreas() {
  const { t } = useI18n();
  const session = useSession();
  const store = useAdminStore();
  const warn = useWarnings();
  const settings = computed(() => session.has(manage.settings));
  const plainAreas = usePlainAreas();
  const areas = computed<AdminArea[]>(() => [
    {
      key: "allgemein",
      label: t("admin.general"),
      show: settings.value,
      warning: warn.mail(),
    },
    {
      key: "standorte",
      label: t("admin.campuses"),
      show: settings.value,
      count: active(store.names.campuses).length,
      warning: warn.campuses(),
    },
    {
      key: "orte",
      label: t("admin.rooms"),
      show: session.has(manage.venue),
      count: active(store.visibleVenues).length,
      warning: warn.venues(),
    },
    {
      key: "eventgruppen",
      label: t("admin.eventGroups"),
      show: session.has(manage.eventGroup),
      count: active(store.visibleEventGroups).length,
      warning: warn.eventGroups(),
    },
    {
      key: "dienstkategorien",
      label: t("admin.categories"),
      show: session.can(manage.service),
      count: store.categories.length,
      warning: warn.categories(),
    },
    {
      key: "dienste",
      label: t("admin.services"),
      show: session.has(manage.service),
      count: store.services.length,
      warning: warn.services(),
    },
    {
      key: "benutzergruppen",
      label: t("group.userGroups"),
      show: session.has(manage.access),
      count: store.userGroups.length,
    },
    {
      key: "gruppentypen",
      label: t("group.types"),
      show: session.has("group.type.manage"),
      count: store.groupTypes.length,
      warning: warn.groupTypes(),
    },
    {
      key: "personenstatus",
      label: t("admin.statuses"),
      show: settings.value,
      count: active(store.names["person-statuses"]).length,
    },
    ...plainAreas(),
  ]);
  return computed(() => areas.value.filter((area) => area.show));
}

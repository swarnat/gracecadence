import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { api, result } from "../../api";
import { useSession } from "../../session";
import type {
  Directory,
  EventGroup,
  Group,
  GroupType,
  NamedRecord,
  Service,
  Venue,
} from "../../types";

/** Name lists managed with NamedRecords. */
export type NamedResource =
  "campuses" | "person-statuses" | "service-categories";

/** Rights that decide which administration data the actor manages. */
export const manage = {
  settings: "settings.manage",
  venue: "venue.manage",
  eventGroup: "eventGroup.manage",
  service: "service.manage",
  access: "access.manage",
} as const;

export const active = <T extends { archivedAt: string | null }>(items: T[]) =>
  items.filter((item) => !item.archivedAt);

function useRecords(session: ReturnType<typeof useSession>) {
  const directory = ref<Directory>();
  const mailFailures = ref<number>();
  const groupTypes = ref<GroupType[]>([]);
  const venues = ref<Venue[]>([]);
  const eventGroups = ref<EventGroup[]>([]);
  const services = ref<Service[]>([]);
  const groups = ref<Group[]>([]);
  const names = ref<Record<NamedResource, NamedRecord[]>>({
    campuses: [],
    "person-statuses": [],
    "service-categories": [],
  });
  const adminList = (resource: "campuses" | "person-statuses") => async () => {
    if (!session.has(manage.settings)) return;
    names.value[resource] = await result(
      api.GET("/api/admin/directory/{resource}", {
        params: { path: { resource } },
      }),
    );
  };
  /** One loader per resource; each skips what the actor may not manage. */
  const loaders = {
    directory: async () => {
      directory.value = await result(api.GET("/api/directory"));
    },
    mailFailures: async () => {
      if (!session.can(manage.settings)) return;
      const delivery = await result(api.GET("/api/admin/mail-delivery"));
      mailFailures.value = delivery.failedLast24Hours;
    },
    groupTypes: async () => {
      if (session.has("group.type.manage"))
        groupTypes.value = await result(api.GET("/api/group-types"));
    },
    venues: async () => {
      if (session.has(manage.venue))
        venues.value = await result(api.GET("/api/venues"));
    },
    eventGroups: async () => {
      if (session.has(manage.eventGroup))
        eventGroups.value = await result(api.GET("/api/event-groups"));
    },
    services: async () => {
      if (session.has(manage.service))
        services.value = await result(api.GET("/api/services"));
    },
    groups: async () => {
      if (session.has(manage.service) || session.has(manage.access))
        groups.value = await result(api.GET("/api/groups"));
    },
    campuses: adminList("campuses"),
    "person-statuses": adminList("person-statuses"),
    "service-categories": async () => {
      if (session.can(manage.service))
        names.value["service-categories"] = await result(
          api.GET("/api/service-categories"),
        );
    },
  };
  return {
    directory,
    mailFailures,
    groupTypes,
    venues,
    eventGroups,
    services,
    groups,
    names,
    loaders,
  };
}

function useDerived(
  records: ReturnType<typeof useRecords>,
  session: ReturnType<typeof useSession>,
) {
  const allCampuses = computed(() => records.directory.value?.campuses ?? []);
  const campusesWith = (permission: (typeof manage)["eventGroup" | "venue"]) =>
    computed(() =>
      allCampuses.value.filter((item) =>
        session.can(permission, { campusId: item.id }),
      ),
    );
  const eventCampuses = campusesWith(manage.eventGroup);
  const venueCampuses = campusesWith(manage.venue);
  const inCampuses = <T extends { campusId: string }>(
    items: T[],
    campuses: { id: string }[],
  ) =>
    items.filter((item) =>
      campuses.some((campus) => campus.id === item.campusId),
    );
  const visibleEventGroups = computed(() =>
    inCampuses(records.eventGroups.value, eventCampuses.value),
  );
  const visibleVenues = computed(() =>
    inCampuses(records.venues.value, venueCampuses.value),
  );
  const teams = computed(() =>
    records.groups.value.filter(
      (item) =>
        item.type.purpose === "TEAM" &&
        item.state !== "ARCHIVED" &&
        session.can(manage.service, {
          groupIds: [item.id],
          campusId: item.campusId,
        }),
    ),
  );
  const userGroups = computed(() =>
    records.groups.value.filter(
      (item) => item.type.purpose === "USER" && item.state !== "ARCHIVED",
    ),
  );
  const categories = computed(() =>
    active(records.names.value["service-categories"]),
  );
  /** Campuses of active event groups without any active venue to hold events. */
  const campusesWithoutVenue = computed(() =>
    session.has(manage.venue)
      ? allCampuses.value.filter(
          (campus) =>
            active(visibleEventGroups.value).some(
              (item) => item.campusId === campus.id,
            ) &&
            !active(records.venues.value).some(
              (item) => item.campusId === campus.id,
            ),
        )
      : [],
  );

  return {
    allCampuses,
    eventCampuses,
    venueCampuses,
    visibleEventGroups,
    visibleVenues,
    teams,
    userGroups,
    categories,
    campusesWithoutVenue,
  };
}

export type AdminResource = keyof ReturnType<typeof useRecords>["loaders"];

/**
 * Data of the administration areas, loaded per resource. The page loads what
 * the area menu counts; saving in one area reloads only its own resource.
 */
export const useAdminStore = defineStore("admin", () => {
  const session = useSession();
  const records = useRecords(session);
  const loaded = new Set<AdminResource>();
  let owner = "";

  function reload(...resources: AdminResource[]) {
    return Promise.all(
      resources.map(async (resource) => {
        await records.loaders[resource]();
        loaded.add(resource);
      }),
    );
  }
  /** Loads resources not yet loaded for the current actor. */
  function ensure(...resources: AdminResource[]) {
    const actor = (session.actor?.personId ?? "") + ":" + session.readOnly;
    if (actor !== owner) {
      owner = actor;
      loaded.clear();
    }
    return reload(...resources.filter((resource) => !loaded.has(resource)));
  }

  const derived = useDerived(records, session);

  return {
    ...records,
    ...derived,
    ensure,
    reload,
  };
});

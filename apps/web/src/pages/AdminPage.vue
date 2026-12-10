<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { useI18n } from "vue-i18n";
import {
  dto,
  eventGroupColorOptions,
  eventGroupColors,
} from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { useSession } from "../session";
import { useTask } from "../task";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";
import NamedRecords from "../components/NamedRecords.vue";
import AuditHistory from "../components/AuditHistory.vue";

type Resource = "campuses" | "person-statuses" | "service-categories";
const session = useSession();
const { run, error, busy, notice } = useTask();
const writable = computed(() => !session.actor?.simulation);
const settings = ref<z.infer<typeof dto.settings>>({
  name: "",
  reminderHours: 48,
});
const info = ref<z.infer<typeof dto.directory>>();
const mailFailures = ref<number>();
const names = ref<Record<Resource, z.infer<typeof dto.named>[]>>({
  campuses: [],
  "person-statuses": [],
  "service-categories": [],
});
const groupTypes = ref<z.infer<typeof dto.groupType>[]>([]);
const groups = ref<z.infer<typeof dto.group>[]>([]);
const venues = ref<z.infer<typeof dto.venue>[]>([]);
const eventGroups = ref<z.infer<typeof dto.eventGroup>[]>([]);
const services = ref<z.infer<typeof dto.service>[]>([]);
const audit = ref<z.infer<typeof dto.audit>[]>();
const typeId = ref("");
const type = ref<z.infer<typeof dto.groupTypeInput>>({
  name: "",
  purpose: "TEAM",
  roles: [""],
});
const eventGroupId = ref("");
const eventGroup = ref<z.infer<typeof dto.eventGroupInput>>({
  name: "",
  campusId: "",
});
const venueId = ref("");
const venue = ref<z.infer<typeof dto.venueInput>>({
  name: "",
  campusId: "",
  room: "",
  address: "",
});
const serviceId = ref("");
const service = ref<z.infer<typeof dto.serviceInput>>({
  name: "",
  categoryId: "",
  teamId: "",
});
const allCampuses = computed(() => info.value?.campuses ?? []);
const eventCampuses = computed(() =>
  allCampuses.value.filter((item) =>
    session.can("eventGroup.manage", { campusId: item.id }),
  ),
);
const venueCampuses = computed(() =>
  allCampuses.value.filter((item) =>
    session.can("venue.manage", { campusId: item.id }),
  ),
);
const teams = computed(() =>
  groups.value.filter(
    (item) =>
      item.type.purpose === "TEAM" &&
      item.state !== "ARCHIVED" &&
      session.can("service.manage", {
        groupIds: [item.id],
        campusId: item.campusId,
      }),
  ),
);

const route = useRoute();
const { t } = useI18n();
const active = <T extends { archivedAt: string | null }>(items: T[]) =>
  items.filter((item) => !item.archivedAt);
const visibleEventGroups = computed(() =>
  eventGroups.value.filter((item) =>
    eventCampuses.value.some((campus) => campus.id === item.campusId),
  ),
);
const visibleVenues = computed(() =>
  venues.value.filter((item) =>
    venueCampuses.value.some((campus) => campus.id === item.campusId),
  ),
);
const hasCategory = computed(
  () => active(names.value["service-categories"]).length > 0,
);
/** Campuses of active event groups without any active venue to hold events. */
const campusesWithoutVenue = computed(() =>
  session.has("venue.manage")
    ? allCampuses.value.filter(
        (campus) =>
          active(visibleEventGroups.value).some(
            (item) => item.campusId === campus.id,
          ) &&
          !active(venues.value).some((item) => item.campusId === campus.id),
      )
    : [],
);

type Area = {
  key: string;
  label: string;
  show: boolean;
  count?: number;
  /** What needs checking; shown as icon in the menu and as hint in the area. */
  warning?: string;
};
const areas = computed<Area[]>(() => [
  {
    key: "allgemein",
    label: t("admin.general"),
    show: session.has("settings.manage"),
    warning: mailFailures.value
      ? t("admin.warn.mail", { count: mailFailures.value })
      : undefined,
  },
  {
    key: "standorte",
    label: t("admin.campuses"),
    show: session.has("settings.manage"),
    count: active(names.value.campuses).length,
    warning: active(names.value.campuses).length
      ? undefined
      : t("admin.warn.campus"),
  },
  {
    key: "orte",
    label: t("admin.rooms"),
    show: session.has("venue.manage"),
    count: active(visibleVenues.value).length,
    warning:
      venueCampuses.value.length && !active(visibleVenues.value).length
        ? t("admin.warn.venue")
        : undefined,
  },
  {
    key: "eventgruppen",
    label: t("admin.eventGroups"),
    show: session.has("eventGroup.manage"),
    count: active(visibleEventGroups.value).length,
    warning: !eventCampuses.value.length
      ? undefined
      : !active(visibleEventGroups.value).length
        ? t("admin.warn.eventGroup")
        : campusesWithoutVenue.value.length
          ? t("admin.warn.eventGroupVenue", {
              campuses: campusesWithoutVenue.value
                .map((campus) => campus.name)
                .join(", "),
            })
          : undefined,
  },
  {
    key: "dienstkategorien",
    label: t("admin.categories"),
    show: session.can("service.manage"),
    count: active(names.value["service-categories"]).length,
    warning: hasCategory.value ? undefined : t("admin.warn.category"),
  },
  {
    key: "dienste",
    label: t("admin.services"),
    show: session.has("service.manage"),
    count: services.value.length,
    warning: !session.can("service.manage")
      ? undefined
      : !teams.value.length
        ? t("admin.warn.team")
        : !hasCategory.value
          ? t("admin.warn.category")
          : !services.value.length
            ? t("admin.warn.service")
            : undefined,
  },
  {
    key: "gruppentypen",
    label: t("group.types"),
    show: session.has("group.type.manage"),
    count: groupTypes.value.length,
    warning: groupTypes.value.some((item) => item.purpose === "TEAM")
      ? undefined
      : t("admin.warn.teamType"),
  },
  {
    key: "personenstatus",
    label: t("admin.statuses"),
    show: session.has("settings.manage"),
    count: active(names.value["person-statuses"]).length,
  },
  {
    key: "audit",
    label: t("admin.audit"),
    show: session.has("audit.read") && session.can("person.read", {}, 5),
  },
]);
const visibleAreas = computed(() => areas.value.filter((area) => area.show));
const current = computed(
  () =>
    visibleAreas.value.find((area) => area.key === route.query.bereich) ??
    visibleAreas.value[0],
);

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

async function load({ resetSettings = false } = {}) {
  await Promise.all([
    result(api.GET("/api/directory")).then((item) => {
      const previous = info.value?.settings;
      if (
        resetSettings ||
        !previous ||
        (settings.value.name === previous.name &&
          settings.value.reminderHours === previous.reminderHours)
      )
        settings.value = {
          name: item.settings.name,
          reminderHours: item.settings.reminderHours,
        };
      info.value = item;
      if (!eventGroup.value.campusId)
        eventGroup.value.campusId = eventCampuses.value[0]?.id ?? "";
      // A link from event planning names the campus that lacks a venue.
      const requested = venueCampuses.value.find(
        ({ id }) => id === route.query.standort,
      );
      if (requested && !venueId.value) venue.value.campusId = requested.id;
      else if (!venue.value.campusId)
        venue.value.campusId = venueCampuses.value[0]?.id ?? "";
    }),
    session.can("settings.manage") &&
      result(api.GET("/api/admin/mail-delivery")).then(
        ({ failedLast24Hours }) => {
          mailFailures.value = failedLast24Hours;
        },
      ),
    session.has("group.type.manage") &&
      result(api.GET("/api/group-types")).then((items) => {
        groupTypes.value = items;
      }),
    session.has("venue.manage") &&
      result(api.GET("/api/venues")).then((items) => {
        venues.value = items;
      }),
    session.has("eventGroup.manage") &&
      result(api.GET("/api/event-groups")).then((items) => {
        eventGroups.value = items;
      }),
    session.has("service.manage") &&
      result(api.GET("/api/services")).then((items) => {
        services.value = items;
      }),
    session.has("service.manage") &&
      result(api.GET("/api/groups")).then((items) => {
        groups.value = items;
      }),
    session.can("service.manage") &&
      result(api.GET("/api/service-categories")).then((items) => {
        names.value["service-categories"] = items;
      }),
    ...(["campuses", "person-statuses"] as const).map(
      (resource) =>
        session.has("settings.manage") &&
        result(
          api.GET("/api/admin/directory/{resource}", {
            params: { path: { resource } },
          }),
        ).then((items) => {
          names.value[resource] = items;
        }),
    ),
  ]);
}
void run(load);

function named(
  resource: Resource,
  body: { name: string } | { archived: boolean },
  id?: string,
) {
  return run(async () => {
    if (resource === "service-categories") {
      if (id)
        await result(
          api.PATCH("/api/service-categories/{id}", {
            params: { path: { id } },
            body,
          }),
        );
      else if ("name" in body)
        await result(api.POST("/api/service-categories", { body }));
    } else if (id)
      await result(
        api.PATCH("/api/admin/directory/{resource}/{id}", {
          params: { path: { resource, id } },
          body,
        }),
      );
    else if ("name" in body)
      await result(
        api.POST("/api/admin/directory/{resource}", {
          params: { path: { resource } },
          body,
        }),
      );
    await load();
  }, "common.saved");
}
function saveSettings() {
  return run(async () => {
    const saved = await result(
      api.PATCH("/api/admin/settings", { body: settings.value }),
    );
    session.parishName = saved.name;
    await load({ resetSettings: true });
  }, "common.saved");
}
function setType(item?: (typeof groupTypes.value)[number]) {
  typeId.value = item?.id ?? "";
  type.value = item
    ? {
        name: item.name,
        purpose: item.purpose,
        roles: item.roles.map((role) => role.name),
      }
    : { name: "", purpose: "TEAM", roles: [""] };
}
function saveType() {
  return run(async () => {
    const body = {
      ...type.value,
      roles: type.value.roles.filter((role) => role.trim()),
    };
    if (typeId.value)
      await result(
        api.PATCH("/api/group-types/{id}", {
          params: { path: { id: typeId.value } },
          body,
        }),
      );
    else await result(api.POST("/api/group-types", { body }));
    setType();
    await load();
  }, "common.saved");
}
function setEventGroup(item?: (typeof eventGroups.value)[number]) {
  eventGroupId.value = item?.id ?? "";
  eventGroup.value = {
    name: item?.name ?? "",
    campusId: item?.campusId ?? eventCampuses.value[0]?.id ?? "",
    color: item?.color,
    description: item?.description ?? "",
    swapNeedsApproval: item?.swapNeedsApproval ?? false,
  };
}
function saveEventGroup() {
  return run(async () => {
    const body = eventGroup.value;
    if (eventGroupId.value)
      await result(
        api.PATCH("/api/event-groups/{id}", {
          params: { path: { id: eventGroupId.value } },
          body,
        }),
      );
    else await result(api.POST("/api/event-groups", { body }));
    setEventGroup();
    await load();
  }, "common.saved");
}
function setVenue(item?: (typeof venues.value)[number]) {
  venueId.value = item?.id ?? "";
  venue.value = {
    name: item?.name ?? "",
    campusId: item?.campusId ?? venueCampuses.value[0]?.id ?? "",
    address: item?.address ?? "",
    room: item?.room ?? "",
  };
}
function saveVenue() {
  return run(async () => {
    const body = venue.value;
    if (venueId.value)
      await result(
        api.PATCH("/api/venues/{id}", {
          params: { path: { id: venueId.value } },
          body,
        }),
      );
    else await result(api.POST("/api/venues", { body }));
    setVenue();
    await load();
  }, "common.saved");
}
function setService(item?: (typeof services.value)[number]) {
  serviceId.value = item?.id ?? "";
  service.value = {
    name: item?.name ?? "",
    teamId: item?.teamId ?? "",
    categoryId: item?.categoryId ?? "",
  };
}
function saveService() {
  return run(async () => {
    const body = service.value;
    if (serviceId.value)
      await result(
        api.PATCH("/api/services/{id}", {
          params: { path: { id: serviceId.value } },
          body,
        }),
      );
    else await result(api.POST("/api/services", { body }));
    setService();
    await load();
  }, "common.saved");
}
function showAudit() {
  return run(async () => {
    audit.value = await result(api.GET("/api/admin/audit"));
  });
}
</script>

<template>
  <PageHeading :title="$t('admin.title')" :summary="$t('admin.summary')" />
  <div class="admin-layout">
    <nav ref="areaNav" class="admin-areas" :aria-label="$t('admin.areas')">
      <RouterLink
        v-for="area in visibleAreas"
        :key="area.key"
        :to="{ query: { bereich: area.key } }"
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
      v-if="current"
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
      <Feedback :error="error" :busy="busy" :notice="notice" />
      <div v-if="current.warning" class="admin-warning" role="note">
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
          {{ current.warning }}
          <RouterLink
            v-if="current.key === 'eventgruppen' && campusesWithoutVenue.length"
            :to="{ query: { bereich: 'orte' } }"
            >{{ $t("admin.goTo", { area: $t("admin.rooms") }) }}</RouterLink
          >
          <RouterLink
            v-else-if="
              current.key === 'dienste' &&
              !teams.length &&
              session.has('group.read')
            "
            to="/gruppen"
            >{{ $t("admin.goTo", { area: $t("nav.groups") }) }}</RouterLink
          >
          <RouterLink
            v-else-if="current.key === 'dienste' && !hasCategory"
            :to="{ query: { bereich: 'dienstkategorien' } }"
            >{{
              $t("admin.goTo", { area: $t("admin.categories") })
            }}</RouterLink
          >
        </span>
      </div>

      <template v-if="current.key === 'allgemein'">
        <form class="stack" @submit.prevent="saveSettings">
          <p v-if="mailFailures !== undefined" class="muted">
            E-Mails mit endgültigem Versandfehler in den letzten 24 Stunden:
            {{ mailFailures }}
          </p>
          <div class="fields">
            <label class="field"
              >{{ $t("admin.parish") }}
              <input
                v-model="settings.name"
                required
                maxlength="150"
                :readonly="!writable"
            /></label>
            <label class="field"
              >{{ $t("admin.reminder") }}
              <input
                v-model.number="settings.reminderHours"
                type="number"
                min="1"
                max="720"
                required
                :readonly="!writable"
            /></label>
          </div>
          <div v-if="writable">
            <q-btn
              type="submit"
              no-caps
              color="primary"
              :label="$t('common.save')"
              :disable="busy"
            />
          </div>
        </form>
      </template>

      <NamedRecords
        v-else-if="current.key === 'standorte'"
        :records="names.campuses"
        :writable="writable"
        :busy="busy"
        @name="(name, id) => named('campuses', { name }, id)"
        @archive="(id, archived) => named('campuses', { archived }, id)"
      />

      <NamedRecords
        v-else-if="current.key === 'personenstatus'"
        :records="names['person-statuses']"
        :writable="writable"
        :busy="busy"
        @name="(name, id) => named('person-statuses', { name }, id)"
        @archive="(id, archived) => named('person-statuses', { archived }, id)"
      />

      <NamedRecords
        v-else-if="current.key === 'dienstkategorien'"
        :records="names['service-categories']"
        :writable="writable"
        :busy="busy"
        @name="(name, id) => named('service-categories', { name }, id)"
        @archive="
          (id, archived) => named('service-categories', { archived }, id)
        "
      />

      <template v-else-if="current.key === 'gruppentypen'">
        <div
          v-for="item in groupTypes"
          :key="item.id"
          class="toolbar admin-row"
        >
          <div>
            {{ item.name }} ·
            {{ item.roles.map((role) => role.name).join(", ") }}
          </div>
          <q-btn
            v-if="writable"
            flat
            no-caps
            :label="$t('common.edit')"
            @click="setType(item)"
          />
        </div>
        <form v-if="writable" class="stack" @submit.prevent="saveType">
          <div class="fields">
            <label class="field"
              >{{ $t("common.name") }} <input v-model="type.name" required
            /></label>
            <label class="field"
              >{{ $t("group.purpose") }}
              <select v-model="type.purpose">
                <option
                  v-for="key in dto.groupPurpose.options"
                  :key="key"
                  :value="key"
                >
                  {{ $t("group." + key) }}
                </option>
              </select></label
            >
          </div>
          <div class="fields">
            <label v-for="(_, index) in type.roles" :key="index" class="field"
              >{{ $t("group.role") }}
              <input v-model="type.roles[index]" required
            /></label>
          </div>
          <div class="actions">
            <q-btn
              outline
              no-caps
              color="primary"
              :label="$t('group.addRole')"
              @click="type.roles.push('')"
            /><q-btn
              type="submit"
              no-caps
              color="primary"
              :label="$t(typeId ? 'common.save' : 'common.add')"
              :disable="busy"
            /><q-btn
              v-if="typeId"
              flat
              no-caps
              :label="$t('common.cancel')"
              @click="setType()"
            />
          </div>
        </form>
      </template>

      <template v-else-if="current.key === 'eventgruppen'">
        <p v-if="!visibleEventGroups.length" class="muted">
          {{ $t("common.empty") }}
        </p>
        <div
          v-for="item in visibleEventGroups"
          :key="item.id"
          class="toolbar admin-row"
        >
          <div class="event-group-label">
            <span
              class="color-swatch"
              aria-hidden="true"
              :style="{ backgroundColor: eventGroupColors[item.color] }"
            ></span>
            <span
              ><RouterLink :to="'/eventgruppen/' + item.id">{{
                item.name
              }}</RouterLink>
              ·
              {{
                allCampuses.find((campus) => campus.id === item.campusId)?.name
              }}
              <span
                v-if="
                  !item.archivedAt &&
                  campusesWithoutVenue.some(
                    (campus) => campus.id === item.campusId,
                  )
                "
                class="missing"
                >· {{ $t("admin.noVenue") }}</span
              ></span
            >
          </div>
          <q-btn
            v-if="writable"
            flat
            no-caps
            :label="$t('common.edit')"
            @click="setEventGroup(item)"
          />
        </div>
        <form
          v-if="writable && eventCampuses.length"
          class="stack"
          @submit.prevent="saveEventGroup"
        >
          <div class="fields">
            <label class="field"
              >{{ $t("common.name") }}
              <input v-model="eventGroup.name" required
            /></label>
            <label class="field"
              >{{ $t("person.campusId") }}
              <select v-model="eventGroup.campusId" required>
                <option
                  v-for="item in eventCampuses"
                  :key="item.id"
                  :value="item.id"
                >
                  {{ item.name }}
                </option>
              </select></label
            >
            <label class="field">
              {{ $t("admin.eventGroupColor") }}
              <select v-model="eventGroup.color">
                <option v-if="!eventGroupId" :value="undefined">
                  {{ $t("admin.automaticColor") }}
                </option>
                <option
                  v-for="color in eventGroupColorOptions"
                  :key="color"
                  :value="color"
                >
                  {{ $t(`admin.eventGroupColors.${color}`) }}
                </option>
              </select>
            </label>
          </div>
          <label class="field">
            Beschreibung
            <textarea
              v-model="eventGroup.description"
              rows="3"
              maxlength="4000"
            />
          </label>
          <label class="check"
            ><input v-model="eventGroup.swapNeedsApproval" type="checkbox" />
            {{ $t("swap.needsApproval") }}</label
          >
          <div class="actions">
            <q-btn
              type="submit"
              no-caps
              color="primary"
              :label="$t(eventGroupId ? 'common.save' : 'common.add')"
              :disable="busy"
            /><q-btn
              v-if="eventGroupId"
              flat
              no-caps
              :label="$t('common.cancel')"
              @click="setEventGroup()"
            />
          </div>
        </form>
      </template>

      <template v-else-if="current.key === 'orte'">
        <p v-if="!visibleVenues.length" class="muted">
          {{ $t("common.empty") }}
        </p>
        <div
          v-for="item in visibleVenues"
          :key="item.id"
          class="toolbar admin-row"
        >
          <div>{{ item.name }} · {{ item.room ?? item.address }}</div>
          <q-btn
            v-if="writable"
            flat
            no-caps
            :label="$t('common.edit')"
            @click="setVenue(item)"
          />
        </div>
        <form
          v-if="writable && venueCampuses.length"
          class="stack"
          @submit.prevent="saveVenue"
        >
          <div class="fields">
            <label class="field"
              >{{ $t("common.name") }} <input v-model="venue.name" required
            /></label>
            <label class="field"
              >{{ $t("person.campusId") }}
              <select v-model="venue.campusId" required>
                <option
                  v-for="item in venueCampuses"
                  :key="item.id"
                  :value="item.id"
                >
                  {{ item.name }}
                </option>
              </select></label
            >
            <label class="field"
              >{{ $t("admin.room") }} <input v-model="venue.room"
            /></label>
            <label class="field"
              >{{ $t("admin.address") }} <input v-model="venue.address"
            /></label>
          </div>
          <div class="actions">
            <q-btn
              type="submit"
              no-caps
              color="primary"
              :label="$t(venueId ? 'common.save' : 'common.add')"
              :disable="busy"
            /><q-btn
              v-if="venueId"
              flat
              no-caps
              :label="$t('common.cancel')"
              @click="setVenue()"
            />
          </div>
        </form>
      </template>

      <template v-else-if="current.key === 'dienste'">
        <p v-if="!session.can('service.manage') && writable" class="muted">
          Zum Anlegen von Diensten brauchst du das globale Recht „Dienstkatalog
          verwalten“.
        </p>
        <div v-for="item in services" :key="item.id" class="toolbar admin-row">
          <div>
            {{ item.name }} · {{ item.category.name }} ·
            {{ groups.find((team) => team.id === item.teamId)?.name }}
          </div>
          <q-btn
            v-if="writable"
            flat
            no-caps
            :label="$t('common.edit')"
            @click="setService(item)"
          />
        </div>
        <form
          v-if="
            writable &&
            teams.length &&
            names['service-categories'].some((item) => !item.archivedAt)
          "
          class="stack"
          @submit.prevent="saveService"
        >
          <div class="fields">
            <label class="field"
              >{{ $t("common.name") }} <input v-model="service.name" required
            /></label>
            <label class="field"
              >{{ $t("admin.category") }}
              <select v-model="service.categoryId" required>
                <option value="">{{ $t("common.choose") }}</option>
                <option
                  v-for="item in names['service-categories'].filter(
                    (item) => !item.archivedAt,
                  )"
                  :key="item.id"
                  :value="item.id"
                >
                  {{ item.name }}
                </option>
              </select></label
            >
            <label class="field"
              >{{ $t("admin.team") }}
              <select v-model="service.teamId" required>
                <option value="">{{ $t("common.choose") }}</option>
                <option v-for="item in teams" :key="item.id" :value="item.id">
                  {{ item.name }}
                </option>
              </select></label
            >
          </div>
          <div class="actions">
            <q-btn
              type="submit"
              no-caps
              color="primary"
              :label="$t(serviceId ? 'common.save' : 'common.add')"
              :disable="busy"
            /><q-btn
              v-if="serviceId"
              flat
              no-caps
              :label="$t('common.cancel')"
              @click="setService()"
            />
          </div>
        </form>
      </template>

      <template v-else-if="current.key === 'audit'">
        <div>
          <q-btn
            outline
            no-caps
            color="primary"
            :label="$t('admin.show')"
            @click="showAudit"
          />
        </div>
        <AuditHistory v-if="audit" :entries="audit" />
      </template>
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
  gap: 2px;
}
.admin-areas a {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 36px;
  padding: 0 10px;
  border-radius: var(--radius-md);
  color: var(--text);
  font: 500 14px/20px var(--font-sans);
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
  font: 400 12px/16px var(--font-sans);
  color: var(--text-3);
}
.warn-icon {
  flex: none;
  color: var(--warning);
}
.admin-area__head {
  display: grid;
  gap: 2px;
}
.admin-warning {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: var(--warning-soft);
  color: var(--text);
}
.admin-warning svg {
  flex: none;
  margin-top: 1px;
  color: var(--warning);
}
.admin-warning a {
  margin-left: var(--space-1);
  font-weight: 600;
}
.admin-row {
  padding-block: var(--space-1);
  border-top: 1px solid var(--line);
}
.missing {
  color: var(--warning);
  font-weight: 600;
}
.event-group-label {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.color-swatch {
  width: 10px;
  height: 10px;
  flex: none;
  border-radius: 3px;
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

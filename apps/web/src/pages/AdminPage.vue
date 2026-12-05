<script setup lang="ts">
import { computed, ref } from "vue";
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
      if (!venue.value.campusId)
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
  <PageHeading :title="$t('admin.title')" :summary="$t('admin.summary')">
    <template v-if="session.can('settings.manage')" #default>
      <q-btn
        outline
        no-caps
        color="primary"
        label="Veranstaltungstypen"
        to="/verwaltung/veranstaltungstypen"
      />
    </template>
  </PageHeading>
  <div class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <section v-if="session.has('settings.manage')" class="panel">
      <form class="stack" @submit.prevent="saveSettings">
        <h2>{{ $t("admin.settings") }}</h2>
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
    </section>
    <div v-if="session.has('settings.manage')" class="grid">
      <NamedRecords
        :title="$t('admin.campuses')"
        :records="names.campuses"
        :writable="writable"
        :busy="busy"
        @name="(name, id) => named('campuses', { name }, id)"
        @archive="(id, archived) => named('campuses', { archived }, id)"
      />
      <NamedRecords
        :title="$t('admin.statuses')"
        :records="names['person-statuses']"
        :writable="writable"
        :busy="busy"
        @name="(name, id) => named('person-statuses', { name }, id)"
        @archive="(id, archived) => named('person-statuses', { archived }, id)"
      />
    </div>
    <section v-if="session.has('group.type.manage')" class="panel stack">
      <h2>{{ $t("group.types") }}</h2>
      <div v-for="item in groupTypes" :key="item.id" class="toolbar">
        <div>
          {{ item.name }} · {{ item.roles.map((role) => role.name).join(", ") }}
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
            >{{ $t("group.role") }} <input v-model="type.roles[index]" required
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
    </section>
    <section
      v-if="session.has('eventGroup.manage')"
      class="panel stack"
      aria-labelledby="event-groups-heading"
    >
      <h2 id="event-groups-heading">{{ $t("admin.eventGroups") }}</h2>
      <div
        v-for="item in eventGroups.filter((item) =>
          eventCampuses.some((campus) => campus.id === item.campusId),
        )"
        :key="item.id"
        class="toolbar"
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
            }}</span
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
            >{{ $t("common.name") }} <input v-model="eventGroup.name" required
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
    </section>
    <section v-if="session.has('venue.manage')" class="panel stack">
      <h2>{{ $t("admin.rooms") }}</h2>
      <div
        v-for="item in venues.filter((item) =>
          venueCampuses.some((campus) => campus.id === item.campusId),
        )"
        :key="item.id"
        class="toolbar"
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
    </section>
    <NamedRecords
      v-if="session.can('service.manage')"
      :title="$t('admin.categories')"
      :records="names['service-categories']"
      :writable="writable"
      :busy="busy"
      @name="(name, id) => named('service-categories', { name }, id)"
      @archive="(id, archived) => named('service-categories', { archived }, id)"
    />
    <section v-if="session.has('service.manage')" class="panel stack">
      <h2>{{ $t("admin.services") }}</h2>
      <div v-for="item in services" :key="item.id" class="toolbar">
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
      <template v-if="writable">
        <p v-if="!session.can('service.manage')" class="muted">
          Zum Anlegen von Diensten brauchst du das globale Recht „Dienstkatalog
          verwalten“.
        </p>
        <template v-else>
          <p v-if="!teams.length" class="muted">
            Zum Anlegen eines Dienstes brauchst du ein sichtbares, nicht
            archiviertes Team.
            <RouterLink v-if="session.has('group.read')" to="/gruppen"
              >Zu den Gruppen</RouterLink
            >
          </p>
          <p
            v-if="!names['service-categories'].some((item) => !item.archivedAt)"
            class="muted"
          >
            Lege im Abschnitt „Dienstkategorien“ eine Kategorie an oder
            reaktiviere eine vorhandene.
          </p>
        </template>
      </template>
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
    </section>
    <section
      v-if="session.has('audit.read') && session.can('person.read', {}, 5)"
      class="panel stack"
    >
      <div class="toolbar">
        <h2>{{ $t("admin.audit") }}</h2>
        <q-btn flat no-caps :label="$t('admin.show')" @click="showAudit" />
      </div>
      <AuditHistory v-if="audit" :entries="audit" />
    </section>
  </div>
</template>

<style scoped>
.grid > .panel {
  margin-top: 0;
}
.event-group-label {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.color-swatch {
  width: 0.8rem;
  height: 0.8rem;
  flex: none;
  border-radius: 50%;
}
</style>

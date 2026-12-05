<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  dto,
  fieldLevels,
  permissions,
  personFields,
  scopes,
  type Permission,
  type PersonField,
  type ScopeKind,
} from "@gemeinde/shared";
import type { z } from "zod";
import { useRouter } from "vue-router";
import { api, result } from "../api";
import { useSession } from "../session";
import { useTask } from "../task";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";

type Bundle = z.infer<typeof dto.bundle>;
type Grant = z.infer<typeof dto.grant>;
const session = useSession();
const router = useRouter();
const { run, error, busy, notice } = useTask();
const manage = computed(() => session.has("access.manage"));
const simulate = computed(() => session.has("access.simulate"));
const writable = computed(() => !session.actor?.simulation);
const directory = ref<z.infer<typeof dto.directory>>();
const groups = ref<z.infer<typeof dto.group>[]>([]);
const eventGroups = ref<z.infer<typeof dto.eventGroup>[]>([]);
const people = ref<z.infer<typeof dto.person>[]>([]);
const bundles = ref<Bundle[]>([]);
const grants = ref<Grant[]>([]);
const editBundle = ref(false);
const editGrant = ref(false);
const bundleId = ref("");
const grantId = ref("");
const bundle = ref<z.infer<typeof dto.bundleInput>>({ name: "", entries: [] });
const grant = ref<z.infer<typeof dto.grantInput>>({
  recipientId: "",
  roleId: null,
  bundleId: null,
  level: null,
  permission: null,
  scope: "GLOBAL",
  scopeId: null,
});
const single = ref(true);
const bundlePermission = ref<Permission>("group.read");
const explanation = ref<z.infer<typeof dto.explanation>>();
const personId = ref("");
const targetPersonId = ref("");
const selectedPermission = ref<Permission>("person.read");
const selectedField = ref<PersonField | "">("");
const selectedScope = ref<ScopeKind>("GLOBAL");
const selectedTarget = ref("");
const at = ref("");
const simulationId = ref("");
const fields = Object.keys(personFields) as PersonField[];
const keys = Object.keys(permissions).sort() as Permission[];
const assignableScopes = computed(() => {
  const entries = single.value
    ? grant.value.permission
      ? [grant.value.permission]
      : []
    : (bundles.value
        .find((item) => item.id === grant.value.bundleId)
        ?.entries.map((entry) => entry.permission) ?? []);
  return scopes.filter((scope) =>
    entries.every((permission) =>
      permissions[permission].scopes.includes(scope),
    ),
  );
});
const recipients = computed(() =>
  groups.value.filter(
    (group) => group.type.purpose === "USER" && group.state !== "ARCHIVED",
  ),
);
const roles = computed(
  () =>
    recipients.value.find((group) => group.id === grant.value.recipientId)?.type
      .roles ?? [],
);
const fieldOptions = computed(() =>
  fieldLevels.map((label, index) => ({ value: index + 1, label })),
);

function targets(scope: ScopeKind) {
  switch (scope) {
    case "GROUP":
      return groups.value.filter((item) => item.state !== "ARCHIVED");
    case "EVENT_GROUP":
      return eventGroups.value;
    case "CAMPUS":
      return directory.value?.campuses ?? [];
    default:
      return [];
  }
}
watch(assignableScopes, (choices) => {
  if (!choices.includes(grant.value.scope)) {
    grant.value.scope = choices[0] ?? "GLOBAL";
    grant.value.scopeId = null;
  }
});

async function loadGrants() {
  if (manage.value)
    [bundles.value, grants.value] = await Promise.all([
      result(api.GET("/api/access/bundles")),
      result(api.GET("/api/access/grants")),
    ]);
}
void run(async () => {
  const [info, visibleGroups, visibleEvents, visiblePeople] = await Promise.all(
    [
      result(api.GET("/api/directory")),
      result(api.GET("/api/groups")),
      result(api.GET("/api/event-groups")),
      simulate.value ? result(api.GET("/api/people")) : Promise.resolve([]),
    ],
  );
  directory.value = info;
  groups.value = visibleGroups;
  eventGroups.value = visibleEvents;
  people.value = visiblePeople;
  await loadGrants();
});

function beginBundle(item?: Bundle) {
  bundleId.value = item?.id ?? "";
  bundle.value = item
    ? { name: item.name, entries: item.entries.map((entry) => ({ ...entry })) }
    : { name: "", entries: [] };
  editBundle.value = true;
}
function addPermission() {
  if (
    !bundle.value.entries.some(
      (entry) => entry.permission === bundlePermission.value,
    )
  )
    bundle.value.entries.push({ permission: bundlePermission.value });
}
function saveBundle() {
  return run(async () => {
    const body = bundle.value;
    if (bundleId.value)
      await result(
        api.PATCH("/api/access/bundles/{id}", {
          params: { path: { id: bundleId.value } },
          body,
        }),
      );
    else await result(api.POST("/api/access/bundles", { body }));
    editBundle.value = false;
    await loadGrants();
  }, "common.saved");
}
function archiveBundle(item: Bundle) {
  if (
    !window.confirm(
      item.archivedAt
        ? "Rollenbündel reaktivieren? Lege anschließend die benötigten Freigaben neu an."
        : "Das Rollenbündel und seine Freigaben archivieren? Beim Reaktivieren musst du die Freigaben neu anlegen.",
    )
  )
    return;
  return run(async () => {
    await result(
      api.PATCH("/api/access/bundles/{id}/archive", {
        params: { path: { id: item.id } },
        body: { archived: !item.archivedAt },
      }),
    );
    await loadGrants();
  }, "common.saved");
}
function beginGrant(item?: Grant) {
  grantId.value = item?.id ?? "";
  single.value = !item?.bundleId;
  grant.value = item
    ? { ...item }
    : {
        recipientId: "",
        roleId: null,
        bundleId: null,
        level: null,
        permission: null,
        scope: "GLOBAL",
        scopeId: null,
      };
  editGrant.value = true;
}
function saveGrant() {
  return run(async () => {
    const body = {
      ...grant.value,
      bundleId: single.value ? null : grant.value.bundleId,
      permission: single.value ? grant.value.permission : null,
      level: single.value ? grant.value.level : null,
      scopeId: grant.value.scope === "GLOBAL" ? null : grant.value.scopeId,
    };
    if (grantId.value)
      await result(
        api.PATCH("/api/access/grants/{id}", {
          params: { path: { id: grantId.value } },
          body,
        }),
      );
    else await result(api.POST("/api/access/grants", { body }));
    editGrant.value = false;
    await loadGrants();
  }, "common.saved");
}
function archiveGrant(id: string) {
  return run(async () => {
    await result(
      api.PATCH("/api/access/grants/{id}/archive", {
        params: { path: { id } },
      }),
    );
    await loadGrants();
  }, "common.saved");
}
function explain() {
  return run(async () => {
    const id = selectedTarget.value || undefined;
    const target =
      selectedScope.value === "GROUP" && id
        ? { groupIds: [id] }
        : selectedScope.value === "EVENT_GROUP" && id
          ? {
              eventGroupId: id,
              campusId: eventGroups.value.find((item) => item.id === id)
                ?.campusId,
            }
          : selectedScope.value === "CAMPUS" && id
            ? { campusId: id }
            : {};
    explanation.value = await result(
      api.POST("/api/access/explain", {
        body: {
          personId: personId.value,
          permission: selectedPermission.value,
          field: selectedField.value || undefined,
          target,
          targetPersonId: targetPersonId.value || undefined,
          at: at.value || undefined,
        },
      }),
    );
  });
}
function startSimulation() {
  return run(async () => {
    await session.simulation(simulationId.value);
    await router.push(
      session.has("person.read")
        ? "/personen"
        : session.has("event.read") || session.has("calendar.read")
          ? "/kalender"
          : "/meine-dienste",
    );
  });
}
</script>

<template>
  <PageHeading :title="$t('access.title')" :summary="$t('access.summary')" />
  <div class="stack">
    <Feedback
      v-if="!editGrant && !editBundle"
      :error="error"
      :busy="busy"
      :notice="notice"
    />
    <section v-if="manage" class="panel stack">
      <div class="toolbar">
        <h2>{{ $t("access.bundles") }}</h2>
        <q-btn
          v-if="writable"
          color="primary"
          no-caps
          :label="$t('access.newBundle')"
          @click="beginBundle()"
        />
      </div>
      <div v-for="item in bundles" :key="item.id" class="toolbar">
        <details>
          <summary>
            <strong>{{ item.name }}</strong>
            <span v-if="item.archivedAt" class="pill ARCHIVED">{{
              $t("common.archived")
            }}</span>
          </summary>
          <ul>
            <li v-for="entry in item.entries" :key="entry.permission">
              {{ permissions[entry.permission].description }} ·
              {{ entry.level ?? permissions[entry.permission].level }}
            </li>
          </ul>
        </details>
        <div v-if="writable" class="actions">
          <q-btn
            flat
            no-caps
            :label="$t('common.edit')"
            @click="beginBundle(item)"
          /><q-btn
            flat
            no-caps
            :label="$t(item.archivedAt ? 'common.restore' : 'common.archive')"
            @click="archiveBundle(item)"
          />
        </div>
      </div>
    </section>
    <section v-if="manage" class="panel stack">
      <div class="toolbar">
        <h2>{{ $t("access.grants") }}</h2>
        <q-btn
          v-if="writable"
          color="primary"
          no-caps
          :label="$t('access.newGrant')"
          @click="beginGrant()"
        />
      </div>
      <div class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>{{ $t("access.recipient") }}</th>
              <th>{{ $t("access.permission") }}</th>
              <th>{{ $t("access.scope") }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in grants" :key="item.id">
              <td>
                {{
                  groups.find((group) => group.id === item.recipientId)?.name ??
                  item.recipientId
                }}<br />{{
                  groups
                    .find((group) => group.id === item.recipientId)
                    ?.type.roles.find((role) => role.id === item.roleId)?.name
                }}
              </td>
              <td>
                {{
                  item.permission ??
                  bundles.find((bundle) => bundle.id === item.bundleId)?.name
                }}<span v-if="item.level"> · {{ item.level }}</span>
              </td>
              <td>
                {{ $t("access." + item.scope) }}<br />{{
                  targets(item.scope).find(
                    (target) => target.id === item.scopeId,
                  )?.name
                }}
              </td>
              <td>
                <span v-if="item.archivedAt" class="pill ARCHIVED">{{
                  $t("common.archived")
                }}</span>
                <div v-else-if="writable" class="actions">
                  <q-btn
                    flat
                    no-caps
                    :label="$t('common.edit')"
                    @click="beginGrant(item)"
                  /><q-btn
                    flat
                    no-caps
                    :label="$t('common.archive')"
                    @click="archiveGrant(item.id)"
                  />
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
    <section v-if="simulate && writable" class="panel stack">
      <h2>{{ $t("access.explain") }}</h2>
      <form class="stack" @submit.prevent="explain">
        <div class="fields">
          <label class="field"
            >{{ $t("access.person") }}
            <select v-model="personId" required>
              <option value="">{{ $t("common.choose") }}</option>
              <option v-for="item in people" :key="item.id" :value="item.id">
                {{ item.firstName }} {{ item.lastName }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("access.permission") }}
            <select
              v-model="selectedPermission"
              @change="
                selectedField = '';
                targetPersonId = '';
              "
            >
              <option v-for="key in keys" :key="key" :value="key">
                {{ key }} · {{ permissions[key].description }}
              </option>
            </select></label
          >
          <label v-if="selectedPermission.startsWith('person.')" class="field"
            >{{ $t("access.field") }}
            <select v-model="selectedField">
              <option value="">{{ $t("common.none") }}</option>
              <option v-for="field in fields" :key="field" :value="field">
                {{ $t("person." + field) }}
              </option>
            </select></label
          >
          <label v-if="selectedPermission.startsWith('person.')" class="field"
            >{{ $t("access.targetPerson") }}
            <select v-model="targetPersonId">
              <option value="">{{ $t("common.none") }}</option>
              <option v-for="item in people" :key="item.id" :value="item.id">
                {{ item.firstName }} {{ item.lastName }}
              </option>
            </select></label
          >
          <label v-if="!targetPersonId" class="field"
            >{{ $t("access.scope") }}
            <select v-model="selectedScope" @change="selectedTarget = ''">
              <option v-for="scope in scopes" :key="scope" :value="scope">
                {{ $t("access." + scope) }}
              </option>
            </select></label
          >
          <label
            v-if="!targetPersonId && selectedScope !== 'GLOBAL'"
            class="field"
            >{{ $t("access.target") }}
            <select v-model="selectedTarget" required>
              <option value="">{{ $t("common.choose") }}</option>
              <option
                v-for="item in targets(selectedScope)"
                :key="item.id"
                :value="item.id"
              >
                {{ item.name }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("group.asOf") }} <input v-model="at" type="date"
          /></label>
        </div>
        <div>
          <q-btn
            type="submit"
            no-caps
            color="primary"
            :disable="busy"
            :label="$t('access.analyze')"
          />
        </div>
      </form>
      <div v-if="explanation" class="stack">
        <div>
          <span class="pill" :class="{ DECLINED: !explanation.allowed }">{{
            $t(explanation.allowed ? "access.allowed" : "access.denied")
          }}</span>
          {{
            $t("access.strength", {
              level: explanation.level,
              required: explanation.requiredLevel,
            })
          }}
        </div>
        <ul v-if="explanation.sources.length">
          <li
            v-for="source in explanation.sources"
            :key="source.grantId + source.roleId"
          >
            {{ source.groupName }} · {{ source.roleName }} ·
            {{ source.bundleName ?? source.permission }} ·
            {{ $t("access." + source.scope.kind) }} · {{ source.level }}
            <small>{{ source.grantId }}</small>
          </li>
        </ul>
      </div>
    </section>
    <section v-if="simulate && writable" class="panel">
      <form class="stack" @submit.prevent="startSimulation">
        <h2>{{ $t("access.simulation") }}</h2>
        <label class="field"
          >{{ $t("access.person") }}
          <select v-model="simulationId" required>
            <option value="">{{ $t("common.choose") }}</option>
            <option v-for="item in people" :key="item.id" :value="item.id">
              {{ item.firstName }} {{ item.lastName }}
            </option>
          </select></label
        >
        <div>
          <q-btn
            type="submit"
            no-caps
            color="primary"
            outline
            :label="$t('access.begin')"
            :disable="busy"
          />
        </div>
      </form>
    </section>
  </div>
  <q-dialog v-model="editBundle">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="saveBundle">
        <h2>{{ $t(bundleId ? "common.edit" : "access.newBundle") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("common.name") }} <input v-model="bundle.name" required
        /></label>
        <label class="field"
          >{{ $t("access.permission") }}
          <select v-model="bundlePermission">
            <option v-for="key in keys" :key="key" :value="key">
              {{ key }} · {{ permissions[key].description }}
            </option>
          </select></label
        >
        <div>
          <q-btn
            outline
            color="primary"
            no-caps
            :label="$t('common.add')"
            @click="addPermission"
          />
        </div>
        <div
          v-for="(entry, index) in bundle.entries"
          :key="entry.permission"
          class="toolbar"
        >
          <strong>{{ entry.permission }}</strong>
          <label class="field"
            >{{ $t("access.level") }}
            <select v-model="entry.level">
              <option :value="undefined">{{ $t("access.default") }}</option>
              <option
                v-for="level in fieldOptions"
                :key="level.value"
                :value="level.value"
              >
                {{ level.label }}
              </option>
            </select></label
          >
          <q-btn
            flat
            no-caps
            :label="$t('common.remove')"
            @click="bundle.entries.splice(index, 1)"
          />
        </div>
        <div class="actions">
          <q-btn
            type="submit"
            color="primary"
            no-caps
            :label="$t('common.save')"
            :disable="busy || !bundle.entries.length"
          /><q-btn
            flat
            no-caps
            :label="$t('common.cancel')"
            @click="editBundle = false"
          />
        </div>
      </form>
    </q-card>
  </q-dialog>
  <q-dialog v-model="editGrant">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="saveGrant">
        <h2>{{ $t(grantId ? "common.edit" : "access.newGrant") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <div class="fields">
          <label class="field"
            >{{ $t("access.recipient") }}
            <select
              v-model="grant.recipientId"
              required
              @change="grant.roleId = null"
            >
              <option value="">{{ $t("common.choose") }}</option>
              <option
                v-for="item in recipients"
                :key="item.id"
                :value="item.id"
              >
                {{ item.name }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("access.optionalRole") }}
            <select v-model="grant.roleId">
              <option :value="null">{{ $t("common.all") }}</option>
              <option v-for="role in roles" :key="role.id" :value="role.id">
                {{ role.name }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("access.kind") }}
            <select v-model="single">
              <option :value="true">{{ $t("access.single") }}</option>
              <option :value="false">{{ $t("access.bundle") }}</option>
            </select></label
          >
          <label v-if="single" class="field"
            >{{ $t("access.permission") }}
            <select v-model="grant.permission" required>
              <option :value="null">{{ $t("common.choose") }}</option>
              <option v-for="key in keys" :key="key" :value="key">
                {{ key }} · {{ permissions[key].description }}
              </option>
            </select></label
          >
          <label v-else class="field"
            >{{ $t("access.bundle") }}
            <select v-model="grant.bundleId" required>
              <option :value="null">{{ $t("common.choose") }}</option>
              <option
                v-for="item in bundles.filter((row) => !row.archivedAt)"
                :key="item.id"
                :value="item.id"
              >
                {{ item.name }}
              </option>
            </select></label
          >
          <label v-if="single" class="field"
            >{{ $t("access.level") }}
            <select v-model="grant.level">
              <option :value="null">{{ $t("access.default") }}</option>
              <option
                v-for="level in fieldOptions"
                :key="level.value"
                :value="level.value"
              >
                {{ level.label }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("access.scope") }}
            <select v-model="grant.scope" @change="grant.scopeId = null">
              <option
                v-for="scope in assignableScopes"
                :key="scope"
                :value="scope"
              >
                {{ $t("access." + scope) }}
              </option>
            </select></label
          >
          <label v-if="grant.scope !== 'GLOBAL'" class="field"
            >{{ $t("access.target") }}
            <select v-model="grant.scopeId" required>
              <option :value="null">{{ $t("common.choose") }}</option>
              <option
                v-for="target in targets(grant.scope)"
                :key="target.id"
                :value="target.id"
              >
                {{ target.name }}
              </option>
            </select></label
          >
        </div>
        <div class="actions">
          <q-btn
            type="submit"
            color="primary"
            no-caps
            :label="$t('common.save')"
            :disable="busy"
          /><q-btn
            flat
            no-caps
            :label="$t('common.cancel')"
            @click="editGrant = false"
          />
        </div>
      </form>
    </q-card>
  </q-dialog>
</template>

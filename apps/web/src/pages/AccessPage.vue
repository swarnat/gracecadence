<script setup lang="ts">
import SearchSelect from "../components/SearchSelect.vue";
import { personChoices } from "../option-search";
import { permissions, type ScopeKind } from "@gemeinde/contracts/access";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import { useSession } from "../session";
import { useTask } from "../task";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";
import FormActions from "../components/FormActions.vue";
import BundleDialog from "../components/access/BundleDialog.vue";
import ExplainAccess from "../components/access/ExplainAccess.vue";
import GrantDialog from "../components/access/GrantDialog.vue";
import GrantTable from "../components/access/GrantTable.vue";
import { simulationStart } from "../components/access/access";
import type {
  Bundle,
  Directory,
  EventGroup,
  Grant,
  Group,
  PersonLabel,
} from "../types";
const session = useSession();
const router = useRouter();
const { t } = useI18n();
const ask = useConfirm();
const { run, error, busy, notice } = useTask();
const manage = computed(() => session.has("access.manage"));
const simulate = computed(() => session.has("access.simulate"));
const writable = computed(() => !session.readOnly);
const directory = ref<Directory>();
const groups = ref<Group[]>([]);
const eventGroups = ref<EventGroup[]>([]);
const people = ref<PersonLabel[]>([]);
const bundles = ref<Bundle[]>([]);
const grants = ref<Grant[]>([]);
const editBundle = ref(false);
const editGrant = ref(false);
const bundleDialog = ref<InstanceType<typeof BundleDialog>>();
const grantDialog = ref<InstanceType<typeof GrantDialog>>();
const simulationId = ref("");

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
      simulate.value
        ? result(api.GET("/api/people/names"))
        : Promise.resolve([]),
    ],
  );
  directory.value = info;
  groups.value = visibleGroups;
  eventGroups.value = visibleEvents;
  people.value = visiblePeople;
  await loadGrants();
});
/** Runs a change, then reloads bundles and grants. */
const change = (callback: () => Promise<void>) =>
  run(async () => {
    await callback();
    await loadGrants();
  }, "common.saved");

async function archiveBundle(item: Bundle) {
  const restore = !!item.archivedAt;
  const confirmed = await ask({
    title: t(
      restore ? "access.restoreBundleTitle" : "access.archiveBundleTitle",
    ),
    message: t(restore ? "access.restoreBundle" : "access.archiveBundle"),
    action: t(restore ? "common.restore" : "common.archive"),
    danger: !restore,
  });
  if (!confirmed) return;
  await change(async () => {
    await result(
      api.PATCH("/api/access/bundles/{id}/archive", {
        params: { path: { id: item.id } },
        body: { archived: !item.archivedAt },
      }),
    );
  });
}
async function archiveGrant(id: string) {
  const confirmed = await ask({
    title: t("access.archiveGrantTitle"),
    message: t("access.archiveGrant"),
    action: t("common.archive"),
    danger: true,
  });
  if (!confirmed) return;
  return change(async () => {
    await result(
      api.PATCH("/api/access/grants/{id}/archive", {
        params: { path: { id } },
      }),
    );
  });
}
function startSimulation() {
  return run(async () => {
    await session.simulate(simulationId.value);
    await router.push(simulationStart((permission) => session.has(permission)));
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
          @click="bundleDialog?.edit()"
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
            @click="bundleDialog?.edit(item)"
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
          @click="grantDialog?.edit()"
        />
      </div>
      <p class="muted small">
        {{ $t("access.userGroupsHint") }}
        <RouterLink to="/verwaltung/benutzergruppen">{{
          $t("admin.goTo", { area: $t("group.userGroups") })
        }}</RouterLink>
      </p>
      <GrantTable
        :grants="grants"
        :groups="groups"
        :bundles="bundles"
        :targets="targets"
        :writable="writable"
        @edit="(item) => grantDialog?.edit(item)"
        @archive="archiveGrant"
      />
    </section>
    <ExplainAccess
      v-if="simulate && writable"
      :people="people"
      :event-groups="eventGroups"
      :targets="targets"
      :busy="busy"
      :run="run"
    />
    <section v-if="simulate && writable" class="panel">
      <form class="stack" @submit.prevent="startSimulation">
        <h2>{{ $t("access.simulation") }}</h2>
        <SearchSelect
          v-model="simulationId"
          :label="$t('access.person')"
          :choices="personChoices(people)"
          required
        />
        <FormActions :label="$t('access.begin')" :busy="busy" outline />
      </form>
    </section>
  </div>
  <BundleDialog
    ref="bundleDialog"
    v-model:open="editBundle"
    :error="error"
    :busy="busy"
    :run="run"
    @saved="run(loadGrants)"
  />
  <GrantDialog
    ref="grantDialog"
    v-model:open="editGrant"
    :groups="groups"
    :bundles="bundles"
    :targets="targets"
    :error="error"
    :busy="busy"
    :run="run"
    @saved="run(loadGrants)"
  />
</template>

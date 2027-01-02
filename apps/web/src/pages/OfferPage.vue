<script setup lang="ts">
import { offerDay, takenPlaces } from "@gemeinde/contracts/registrations";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import GroupMemberDialog from "../components/groups/GroupMemberDialog.vue";
import GroupPublication from "../components/groups/GroupPublication.vue";
import GroupMemberTable from "../components/groups/GroupMemberTable.vue";
import OfferPublication from "../components/OfferPublication.vue";
import OfferRegistrationsPanel from "../components/OfferRegistrationsPanel.vue";
import OfferFieldsPanel from "../components/OfferFieldsPanel.vue";
import OfferAttendance from "../components/OfferAttendance.vue";
import OfferDialog from "../components/OfferDialog.vue";
import PageHeading from "../components/PageHeading.vue";
import { berlinDay, formatDay, formatDayRange } from "../date";
import { useLatest } from "../latest";
import { useSession } from "../session";
import { useTask } from "../task";
import type { Group, Member, OfferGroup } from "../types";

const route = useRoute();
const { t } = useI18n();
const session = useSession();
const { run, error, busy, notice } = useTask();
const id = computed(() => String(route.params.id));
const offerGroup = ref<OfferGroup>();
/** The group with the rights for its members, if the person may see it. */
const group = ref<Group>();
const members = ref<Member[]>([]);
const day = ref(berlinDay());
/** Counts the loads, so that the registrations follow each change. */
const version = ref(0);
const editing = ref<OfferGroup | "new">();
const editingMember = ref(false);
const memberDialog = ref<InstanceType<typeof GroupMemberDialog>>();

const offer = computed(() => offerGroup.value?.offer);
const taken = computed(() =>
  offer.value ? takenPlaces(members.value, offer.value) : 0,
);
const manageable = computed(
  () => !session.readOnly && !!group.value?.canManageMembers,
);
/** Whether the offer still takes registrations by the staff. */
const registrable = computed(
  () =>
    !!offer.value &&
    offerGroup.value?.state === "ACTIVE" &&
    berlinDay() <= offer.value.endsOn,
);
const registrationsPanel = ref<InstanceType<typeof OfferRegistrationsPanel>>();
/** Whoever takes a place is registered, so that the answers are asked for. */
const registers = (roleId: string) =>
  registrable.value &&
  !session.readOnly &&
  !!offerGroup.value?.canManage &&
  offerGroup.value.canRead &&
  !!offer.value?.occupyingRoleIds.includes(roleId);
const canAdd = computed(() => manageable.value && session.has("person.read"));
/** Members by role; roles that take a place come first. */
const sections = computed(() => {
  const occupying = offer.value?.occupyingRoleIds ?? [];
  const rank = (roleId: string) => (occupying.includes(roleId) ? 0 : 1);
  return (offerGroup.value?.roles ?? [])
    .map((role) => ({
      ...role,
      members: members.value.filter(({ roleId }) => roleId === role.id),
    }))
    .sort((a, b) => rank(a.id) - rank(b.id));
});

const latest = useLatest(async (signal, groupId: string) => {
  const [[selected], [visible]] = await Promise.all([
    result(api.GET("/api/offers", { params: { query: { groupId } }, signal })),
    session.has("group.read")
      ? result(
          api.GET("/api/groups", {
            params: { query: { id: groupId } },
            signal,
          }),
        )
      : Promise.resolve([]),
  ]);
  if (!selected) throw new Error(t("offers.unavailable"));
  const today = berlinDay();
  const at = selected.offer ? offerDay(selected.offer, today) : today;
  const listed = visible
    ? await result(
        api.GET("/api/groups/{id}/members", {
          params: { path: { id: groupId }, query: { at } },
          signal,
        }),
      )
    : [];
  return { selected, visible, at, listed };
});
async function load() {
  const loaded = await latest.run(id.value);
  if (!loaded) return;
  offerGroup.value = loaded.selected;
  group.value = loaded.visible;
  day.value = loaded.at;
  members.value = loaded.listed;
  version.value += 1;
}
watch(
  id,
  () => {
    offerGroup.value = undefined;
    group.value = undefined;
    members.value = [];
    void run(load);
  },
  { immediate: true },
);
</script>

<template>
  <Feedback
    v-if="!editingMember"
    :error="error"
    :busy="busy"
    :notice="notice"
  />
  <template v-if="offerGroup">
    <PageHeading
      :title="offerGroup.name"
      :summary="offerGroup.type.name"
      detail
    >
      <template #breadcrumb>
        <RouterLink to="/angebote">{{ $t("offers.title") }}</RouterLink>
      </template>
      <q-btn
        v-if="offerGroup.canManage && !session.readOnly"
        outline
        no-caps
        color="primary"
        :label="$t(offer ? 'common.edit' : 'offers.setUp')"
        @click="editing = offerGroup"
      />
    </PageHeading>
    <div class="stack">
      <section class="panel" :aria-label="$t('offers.overview')">
        <p v-if="!offer" class="muted">{{ $t("offers.notConfigured") }}</p>
        <dl v-else class="gp-dl">
          <div>
            <dt>{{ $t("offers.period") }}</dt>
            <dd>{{ formatDayRange(offer.startsOn, offer.endsOn) }}</dd>
          </div>
          <div>
            <dt>{{ $t("offers.deadline") }}</dt>
            <dd>{{ formatDay(offer.deadline) }}</dd>
          </div>
          <div>
            <dt>{{ $t(group ? "offers.taken" : "offers.capacity") }}</dt>
            <dd>
              {{
                group
                  ? $t("offers.takenOf", { taken, capacity: offer.capacity })
                  : offer.capacity
              }}
            </dd>
          </div>
        </dl>
        <p v-if="offer && taken > offer.capacity" class="error" role="alert">
          {{ $t("offers.overbooked") }}
        </p>
      </section>
      <OfferPublication
        v-if="offer"
        :group="offerGroup"
        :offer="offer"
        @saved="run(load)"
      />
      <GroupPublication
        v-if="offer && offerGroup.canPublish"
        :key="offerGroup.id"
        offer
        :group="offerGroup"
      />
      <OfferRegistrationsPanel
        v-if="offer && offerGroup.canRead"
        ref="registrationsPanel"
        :offer-id="offer.id"
        :name="offerGroup.name"
        :version="version"
        :manageable="offerGroup.canManage && !session.readOnly"
        :registrable="registrable"
        @changed="run(load)"
      />
      <OfferAttendance
        v-if="offer && offer.startsOn <= berlinDay()"
        :offer="offer"
        :editable="offerGroup.canManage && !session.readOnly"
        @saved="run(load)"
      />
      <OfferFieldsPanel
        v-if="offer && offerGroup.canManage"
        :offer-id="offer.id"
        :revision="offer.revision"
        :aged="offer.minAge !== null || offer.maxAge !== null"
        :chooses-role="offer.occupyingRoleIds.length > 1"
        @saved="run(load, 'common.saved')"
      />
      <p v-if="!group" class="panel muted">
        {{ $t("offers.membersForbidden") }}
      </p>
      <template v-else>
        <p class="muted">{{ $t("offers.asOf", { day: formatDay(day) }) }}</p>
        <section
          v-for="role in sections"
          :key="role.id"
          class="panel stack"
          :aria-label="role.name"
        >
          <div class="toolbar">
            <h2>{{ role.name }} ({{ role.members.length }})</h2>
            <q-btn
              v-if="registers(role.id)"
              color="primary"
              outline
              no-caps
              :label="$t('offers.registrations.register')"
              @click="registrationsPanel?.register()"
            />
            <q-btn
              v-else-if="canAdd"
              color="primary"
              outline
              no-caps
              :label="$t('offers.addMember', { role: role.name })"
              @click="memberDialog?.edit(undefined, false, role.id)"
            />
          </div>
          <p v-if="!role.members.length" class="muted">
            {{ $t("offers.noMembers") }}
          </p>
          <div v-else class="table-scroll">
            <GroupMemberTable
              :members="role.members"
              :manageable="manageable"
              @edit="(member, leave) => memberDialog?.edit(member, leave)"
            />
          </div>
        </section>
      </template>
    </div>
  </template>
  <OfferDialog v-model="editing" @saved="run(load, 'common.saved')" />
  <GroupMemberDialog
    v-if="group"
    ref="memberDialog"
    v-model:open="editingMember"
    :group="group"
    :shown-on="day"
    :error="error"
    :busy="busy"
    :run="run"
    @saved="run(load, 'common.saved')"
  />
</template>

<script setup lang="ts">
import { isOfferGroup } from "@gemeinde/contracts/group-publication";
import SearchSelect from "../SearchSelect.vue";
import { computed, ref, watch } from "vue";
import { api, result } from "../../api";
import { berlinDay } from "../../date";
import { useLatest } from "../../latest";
import { useSession } from "../../session";
import { useTask } from "../../task";
import { useTypeFilter } from "../../type-filter";
import Feedback from "../Feedback.vue";
import GroupFormDialog from "./GroupFormDialog.vue";
import GroupPublication from "./GroupPublication.vue";
import GroupMeetings from "./GroupMeetings.vue";
import PostList from "../posts/PostList.vue";
import GroupHistory from "./GroupHistory.vue";
import GroupMemberDialog from "./GroupMemberDialog.vue";
import GroupMemberTable from "./GroupMemberTable.vue";
import GroupTypeFilter from "./GroupTypeFilter.vue";
import type { Group, GroupType, Member, NamedRecord } from "../../types";

/**
 * Groups with their members. User groups grant rights and are kept apart in
 * the administration; all others belong to parish life.
 */
const props = defineProps<{ userGroups?: boolean }>();
const emit = defineEmits<{ saved: [] }>();
const session = useSession();
const { run, error, busy, notice } = useTask();
const allGroups = ref<Group[]>([]);
const listed = (type: Pick<GroupType, "purpose">) =>
  (type.purpose === "USER") === props.userGroups;
const groups = computed(() =>
  allGroups.value.filter(({ type }) => listed(type)),
);
const groupId = ref("");
const group = computed(() =>
  groups.value.find((item) => item.id === groupId.value),
);
/** Parents to choose from; an existing parent of the other kind stays visible. */
const parents = computed(() =>
  allGroups.value.filter(
    ({ id, type }) => listed(type) || id === group.value?.parentId,
  ),
);
const at = ref(berlinDay());
const members = ref<Member[]>([]);
const types = ref<GroupType[]>([]);
const campuses = ref<NamedRecord[]>([]);
/** Counts saved memberships so that a shown history reloads. */
const revision = ref(0);
const editingGroup = ref(false);
const editingMember = ref(false);
const groupDialog = ref<InstanceType<typeof GroupFormDialog>>();
const memberDialog = ref<InstanceType<typeof GroupMemberDialog>>();
const writable = computed(() => !session.readOnly);
const newLabel = computed(() =>
  props.userGroups ? "group.newUserGroup" : "group.new",
);
const canCreate = computed(
  () =>
    writable.value &&
    (session.can("group.edit") ||
      campuses.value.some((campus) =>
        session.can("group.edit", { campusId: campus.id }),
      )),
);
const manageable = computed(
  () =>
    writable.value &&
    !!group.value?.canManageMembers &&
    group.value.state !== "ARCHIVED",
);
const availableTypes = computed(() =>
  [
    ...new Map(
      [...types.value, ...groups.value.map((item) => item.type)].map((type) => [
        type.id,
        type,
      ]),
    ).values(),
  ].filter(listed),
);
const {
  typeId,
  types: usedTypes,
  shown: shownGroups,
} = useTypeFilter(() => groups.value);
const nameOf = (id: string | null | undefined) =>
  allGroups.value.find((item) => item.id === id)?.name;

/** Name with the parent group in front. */
function pathOf({ name, parentId }: Group) {
  const parent = nameOf(parentId);
  return parent ? `${parent} › ${name}` : name;
}

async function loadGroups() {
  allGroups.value = await result(api.GET("/api/groups"));
  if (!groups.value.some((item) => item.id === groupId.value))
    groupId.value = groups.value[0]?.id ?? "";
}
const memberQuery = useLatest((signal, id: string, date: string) =>
  result(
    api.GET("/api/groups/{id}/members", {
      params: { path: { id }, query: { at: date || undefined } },
      signal,
    }),
  ),
);
async function loadMembers() {
  if (!groupId.value) {
    memberQuery.abort();
    members.value = [];
    return;
  }
  const visible = await memberQuery.run(groupId.value, at.value);
  if (visible) members.value = visible;
}
void run(async () => {
  const [info, groupTypes] = await Promise.all([
    result(api.GET("/api/directory")),
    session.has("group.type.manage")
      ? result(api.GET("/api/group-types"))
      : Promise.resolve([]),
  ]);
  campuses.value = info.campuses;
  types.value = groupTypes;
  await loadGroups();
});
watch(typeId, () => {
  if (!shownGroups.value.some(({ id }) => id === groupId.value))
    groupId.value = shownGroups.value[0]?.id ?? "";
});
watch([groupId, at], () => {
  members.value = [];
  void run(loadMembers);
});

async function groupSaved(id: string) {
  await run(loadGroups);
  typeId.value = "";
  groupId.value = id;
  emit("saved");
}
function memberSaved() {
  revision.value++;
  return run(loadMembers);
}
function print() {
  window.print();
}
</script>

<template>
  <div class="stack">
    <Feedback
      v-if="!editingGroup && !editingMember"
      :error="error"
      :busy="busy"
      :notice="notice"
    />
    <div class="panel fields">
      <GroupTypeFilter
        v-if="usedTypes.length > 1"
        v-model="typeId"
        :types="usedTypes"
      />
      <SearchSelect
        v-model="groupId"
        :label="$t('group.select')"
        :choices="
          shownGroups.map((item) => ({ id: item.id, name: pathOf(item) }))
        "
      />
      <q-btn
        v-if="canCreate && availableTypes.length"
        class="new-group"
        color="primary"
        no-caps
        :label="$t(newLabel)"
        @click="groupDialog?.edit()"
      />
    </div>
    <template v-if="group">
      <section class="panel stack">
        <div class="toolbar">
          <div>
            <h2>{{ group.name }}</h2>
            <p class="muted">
              {{ group.type.name }} · {{ $t("state." + group.state) }}
            </p>
          </div>
          <q-btn
            v-if="writable && group.canEdit"
            outline
            color="primary"
            no-caps
            :label="$t('common.edit')"
            @click="groupDialog?.edit(group)"
          />
        </div>
        <div class="toolbar">
          <h3>{{ $t("group.members") }}</h3>
          <div class="actions no-print">
            <q-btn flat no-caps :label="$t('group.print')" @click="print" />
            <q-btn
              v-if="
                writable &&
                group.canManageMembers &&
                group.state !== 'ARCHIVED' &&
                session.has('person.read')
              "
              color="primary"
              no-caps
              :label="$t('group.addMember')"
              @click="memberDialog?.edit()"
            />
          </div>
        </div>
        <label class="field"
          >{{ $t("group.asOf") }} <input v-model="at" type="date"
        /></label>
        <div class="table-scroll">
          <p v-if="!members.length" class="muted">{{ $t("common.empty") }}</p>
          <GroupMemberTable
            v-else
            :members="members"
            :manageable="manageable"
            @edit="(member, leave) => memberDialog?.edit(member, leave)"
          />
        </div>
      </section>
      <GroupMeetings v-if="!userGroups" :group="group" />
      <GroupPublication
        v-if="
          !isOfferGroup(group.type) &&
          !userGroups &&
          session.can('public.publish', {
            groupIds: [group.id],
            campusId: group.campusId,
          })
        "
        :key="group.id + group.state"
        :group="group"
      />
      <PostList v-if="!userGroups" :key="group.id" :group="group" />
      <GroupHistory
        :group-id="group.id"
        :manageable="manageable"
        :revision="revision"
        :run="run"
        @edit="(member) => memberDialog?.edit(member)"
      />
    </template>
  </div>
  <GroupFormDialog
    ref="groupDialog"
    v-model:open="editingGroup"
    :groups="parents"
    :new-label="newLabel"
    :available-types="availableTypes"
    :campuses="campuses"
    :error="error"
    :busy="busy"
    :run="run"
    @saved="groupSaved"
  />
  <GroupMemberDialog
    v-if="group"
    ref="memberDialog"
    v-model:open="editingMember"
    :group="group"
    :error="error"
    :busy="busy"
    :run="run"
    @saved="memberSaved"
  />
</template>

<style scoped>
.new-group {
  place-self: end start;
}
</style>

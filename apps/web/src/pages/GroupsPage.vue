<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { berlinDay } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";

type Group = z.infer<typeof dto.group>;
type Member = z.infer<typeof dto.member>;
type MemberInput = z.infer<typeof dto.memberInput>;
const session = useSession();
const { run, error, busy, notice } = useTask();
const groups = ref<Group[]>([]);
const groupId = ref("");
const group = computed(() =>
  groups.value.find((item) => item.id === groupId.value),
);
const at = ref(berlinDay());
const members = ref<Member[]>([]);
const timeline = ref<Member[]>();
const people = ref<z.infer<typeof dto.personLabel>[]>([]);
const types = ref<z.infer<typeof dto.groupType>[]>([]);
const campuses = ref<z.infer<typeof dto.named>[]>([]);
const editingGroup = ref(false);
const groupForm = ref<z.infer<typeof dto.groupInput>>({
  name: "",
  typeId: "",
  state: "ACTIVE",
  campusId: null,
  parentId: null,
});
const editingMember = ref(false);
const memberForm = ref<MemberInput>({
  personId: "",
  roleId: "",
  state: "ACTIVE",
  validFrom: berlinDay(),
  validTo: null,
});
const leaving = ref(false);
const fixedMember = ref(false);
const writable = computed(() => !session.actor?.simulation);
const canCreate = computed(
  () =>
    writable.value &&
    (session.can("group.edit") ||
      campuses.value.some((campus) =>
        session.can("group.edit", { campusId: campus.id }),
      )),
);
const nameOf = (id: string | null | undefined) =>
  groups.value.find((item) => item.id === id)?.name;

async function loadGroups() {
  groups.value = await result(api.GET("/api/groups"));
  if (!groups.value.some((item) => item.id === groupId.value))
    groupId.value = groups.value[0]?.id ?? "";
}
let memberRequest = 0;
let historyRequest = 0;
async function loadMembers() {
  const request = ++memberRequest;
  const date = at.value;
  const id = groupId.value;
  if (!id) {
    members.value = [];
    return;
  }
  const visible = await result(
    api.GET("/api/groups/{id}/members", {
      params: { path: { id }, query: { at: date || undefined } },
    }),
  );
  if (request === memberRequest && groupId.value === id && at.value === date)
    members.value = visible;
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
watch(groupId, () => {
  historyRequest++;
  members.value = [];
  timeline.value = undefined;
  void run(loadMembers);
});
watch(at, () => {
  members.value = [];
  void run(loadMembers);
});

function editGroup(item?: Group) {
  groupForm.value = item
    ? {
        name: item.name,
        typeId: item.typeId,
        state: item.state,
        campusId: item.campusId,
        parentId: item.parentId,
      }
    : {
        name: "",
        typeId: types.value[0]?.id ?? groups.value[0]?.typeId ?? "",
        state: "ACTIVE",
        campusId: null,
        parentId: null,
      };
  editingGroup.value = true;
}
function saveGroup() {
  return run(async () => {
    const body = groupForm.value;
    const item =
      group.value && editId.value
        ? await result(
            api.PATCH("/api/groups/{id}", {
              params: { path: { id: editId.value } },
              body,
            }),
          )
        : await result(api.POST("/api/groups", { body }));
    await loadGroups();
    groupId.value = item.id;
    editingGroup.value = false;
  }, "common.saved");
}
const editId = ref("");
const availableTypes = computed(() =>
  [
    ...new Map(
      [...types.value, ...groups.value.map((item) => item.type)].map((type) => [
        type.id,
        type,
      ]),
    ).values(),
  ].filter((type) => type.purpose !== "USER" || session.has("access.manage")),
);

function editMember(item?: Member, leave = false) {
  const current = group.value;
  if (!current) return;
  leaving.value = leave;
  fixedMember.value = !!item;
  memberForm.value = {
    personId: item?.personId ?? "",
    roleId: item?.roleId ?? current.type.roles[0]?.id ?? "",
    state: leave ? "LEFT" : (item?.state ?? "ACTIVE"),
    validFrom: berlinDay(),
    validTo:
      leave || (item?.validTo && item.validTo <= berlinDay())
        ? null
        : (item?.validTo ?? null),
  };
  editingMember.value = true;
  if (!item)
    void run(async () => {
      people.value = await result(api.GET("/api/people"));
    });
}
function saveMember() {
  return run(async () => {
    await result(
      api.POST("/api/groups/{id}/members", {
        params: { path: { id: groupId.value } },
        body: {
          ...memberForm.value,
          validTo: memberForm.value.validTo || null,
        },
      }),
    );
    editingMember.value = false;
    await loadMembers();
    if (timeline.value) await showHistory();
  }, "common.saved");
}
async function showHistory() {
  const id = groupId.value;
  if (!id) return;
  const request = ++historyRequest;
  const history = await result(
    api.GET("/api/groups/{id}/member-history", {
      params: { path: { id } },
    }),
  );
  if (request === historyRequest && id === groupId.value)
    timeline.value = history;
}
function print() {
  window.print();
}
</script>

<template>
  <PageHeading :title="$t('group.title')" :summary="$t('group.summary')">
    <q-btn
      v-if="canCreate && availableTypes.length"
      color="primary"
      no-caps
      :label="$t('group.new')"
      @click="
        editId = '';
        editGroup();
      "
    />
  </PageHeading>
  <div class="stack">
    <Feedback
      v-if="!editingGroup && !editingMember"
      :error="error"
      :busy="busy"
      :notice="notice"
    />
    <div class="panel">
      <label class="field"
        >{{ $t("group.select") }}
        <select v-model="groupId">
          <option value="">{{ $t("common.choose") }}</option>
          <option v-for="item in groups" :key="item.id" :value="item.id">
            {{
              item.parentId && nameOf(item.parentId)
                ? nameOf(item.parentId) + " › "
                : ""
            }}{{ item.name }}
          </option>
        </select>
      </label>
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
            @click="
              editId = group.id;
              editGroup(group);
            "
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
              @click="editMember()"
            />
          </div>
        </div>
        <label class="field"
          >{{ $t("group.asOf") }} <input v-model="at" type="date"
        /></label>
        <div class="table-scroll">
          <p v-if="!members.length" class="muted">{{ $t("common.empty") }}</p>
          <table v-else>
            <thead>
              <tr>
                <th>{{ $t("common.name") }}</th>
                <th>{{ $t("group.role") }}</th>
                <th>{{ $t("group.validFrom") }}</th>
                <th>{{ $t("group.validTo") }}</th>
                <th
                  v-if="
                    writable &&
                    group.canManageMembers &&
                    group.state !== 'ARCHIVED'
                  "
                  class="no-print"
                ></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in members" :key="item.id">
                <td>{{ item.person.firstName }} {{ item.person.lastName }}</td>
                <td>{{ item.role.name }}</td>
                <td>{{ item.validFrom }}</td>
                <td>{{ item.validTo ?? "—" }}</td>
                <td
                  v-if="
                    writable &&
                    group.canManageMembers &&
                    group.state !== 'ARCHIVED'
                  "
                  class="no-print"
                >
                  <div class="actions">
                    <q-btn
                      flat
                      no-caps
                      :label="$t('group.change')"
                      @click="editMember(item)"
                    /><q-btn
                      flat
                      no-caps
                      :label="$t('group.end')"
                      @click="editMember(item, true)"
                    />
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
      <section class="panel stack no-print">
        <div class="toolbar">
          <h2>{{ $t("common.history") }}</h2>
          <q-btn
            flat
            no-caps
            :label="$t('admin.show')"
            @click="run(showHistory)"
          />
        </div>
        <div v-if="timeline" class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{{ $t("common.name") }}</th>
                <th>{{ $t("group.role") }}</th>
                <th>{{ $t("group.state") }}</th>
                <th>{{ $t("group.validFrom") }}</th>
                <th>{{ $t("group.validTo") }}</th>
                <th
                  v-if="
                    writable &&
                    group.canManageMembers &&
                    group.state !== 'ARCHIVED'
                  "
                ></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in timeline" :key="item.id">
                <td>{{ item.person.firstName }} {{ item.person.lastName }}</td>
                <td>{{ item.role.name }}</td>
                <td>{{ $t("state." + item.state) }}</td>
                <td>{{ item.validFrom }}</td>
                <td>{{ item.validTo ?? "—" }}</td>
                <td
                  v-if="
                    writable &&
                    group.canManageMembers &&
                    group.state !== 'ARCHIVED'
                  "
                >
                  <q-btn
                    flat
                    no-caps
                    :label="$t('group.change')"
                    @click="editMember(item)"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </div>
  <q-dialog v-model="editingGroup">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="saveGroup">
        <h2>{{ $t(editId ? "common.edit" : "group.new") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("common.name") }} <input v-model="groupForm.name" required
        /></label>
        <div class="fields">
          <label class="field"
            >{{ $t("group.type") }}
            <select v-model="groupForm.typeId" required>
              <option
                v-for="item in availableTypes"
                :key="item.id"
                :value="item.id"
              >
                {{ item.name }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("group.state") }}
            <select v-model="groupForm.state">
              <option
                v-for="state in dto.groupState.options"
                :key="state"
                :value="state"
              >
                {{ $t("state." + state) }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("person.campusId") }}
            <select v-model="groupForm.campusId">
              <option :value="null">{{ $t("common.none") }}</option>
              <option v-for="item in campuses" :key="item.id" :value="item.id">
                {{ item.name }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("group.parent") }}
            <select v-model="groupForm.parentId">
              <option :value="null">{{ $t("common.none") }}</option>
              <option
                v-for="item in groups.filter((item) => item.id !== editId)"
                :key="item.id"
                :value="item.id"
              >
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
            :label="$t('common.save')"
            :disable="busy"
          /><q-btn
            flat
            no-caps
            :label="$t('common.cancel')"
            @click="editingGroup = false"
          />
        </div>
      </form>
    </q-card>
  </q-dialog>
  <q-dialog v-model="editingMember">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="saveMember">
        <h2>
          {{
            $t(
              leaving
                ? "group.end"
                : fixedMember
                  ? "group.change"
                  : "group.addMember",
            )
          }}
        </h2>
        <Feedback :error="error" :busy="busy" />
        <label v-if="!fixedMember" class="field"
          >{{ $t("access.person") }}
          <select v-model="memberForm.personId" required>
            <option value="">{{ $t("common.choose") }}</option>
            <option v-for="item in people" :key="item.id" :value="item.id">
              {{ item.firstName }} {{ item.lastName }}
            </option>
          </select>
        </label>
        <div class="fields">
          <label v-if="!leaving" class="field"
            >{{ $t("group.role") }}
            <select v-model="memberForm.roleId" required>
              <option
                v-for="role in group?.type.roles"
                :key="role.id"
                :value="role.id"
              >
                {{ role.name }}
              </option>
            </select></label
          >
          <label v-if="!leaving" class="field"
            >{{ $t("group.state") }}
            <select v-model="memberForm.state">
              <option
                v-for="state in dto.memberState.options"
                :key="state"
                :value="state"
              >
                {{ $t("state." + state) }}
              </option>
            </select></label
          >
          <label class="field"
            >{{ $t("group.validFrom") }}
            <input v-model="memberForm.validFrom" type="date" required
          /></label>
          <label v-if="!leaving" class="field"
            >{{ $t("group.validTo") }}
            <input v-model="memberForm.validTo" type="date"
          /></label>
        </div>
        <div class="actions">
          <q-btn
            type="submit"
            no-caps
            color="primary"
            :label="$t('common.save')"
            :disable="busy"
          /><q-btn
            flat
            no-caps
            :label="$t('common.cancel')"
            @click="editingMember = false"
          />
        </div>
      </form>
    </q-card>
  </q-dialog>
</template>

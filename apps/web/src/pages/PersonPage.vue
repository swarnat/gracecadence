<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { dto, personFields, type PersonField } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { dateTime } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";
import Feedback from "../components/Feedback.vue";
import AbsencePanel from "../components/AbsencePanel.vue";
import PageHeading from "../components/PageHeading.vue";
import PersonFields from "../components/PersonFields.vue";
import AuditHistory from "../components/AuditHistory.vue";

const id = String(useRoute().params.id);
const params = { path: { id } };
const session = useSession();
const { run, error, busy, notice } = useTask();
const person = ref<z.infer<typeof dto.personDetail>>();
const directory = ref<z.infer<typeof dto.directory>>();
const invitation = ref<z.infer<typeof dto.invitation> | null>();
const people = ref<z.infer<typeof dto.person>[]>([]);
const history = ref<z.infer<typeof dto.audit>[]>();
const activity = ref<z.infer<typeof dto.personActivity>>();
const dialog = ref<"" | "edit" | "relation" | "merge">("");
const dialogOpen = computed({
  get: () => !!dialog.value,
  set: (open: boolean) => {
    if (!open) dialog.value = "";
  },
});
const form = ref<Partial<Record<PersonField, string | null>>>({});
const relation = ref<z.infer<typeof dto.relationshipInput>>({
  targetId: "",
  kind: "PARENT",
});
const sourceId = ref("");
const selected = ref<PersonField[]>([]);
const source = computed(() =>
  people.value.find((item) => item.id === sourceId.value),
);
const fields = Object.keys(personFields) as PersonField[];
const profileFields = computed(() =>
  fields.filter(
    (field) =>
      field !== "firstName" &&
      field !== "lastName" &&
      person.value &&
      Object.hasOwn(person.value, field),
  ),
);
const conflicts = computed(() =>
  source.value && person.value
    ? fields.filter((field) => source.value?.[field] !== person.value?.[field])
    : [],
);
const title = computed(() =>
  person.value
    ? person.value.firstName + " " + person.value.lastName
    : undefined,
);
const write = computed(() => !session.actor?.simulation);
const canLink = computed(
  () => person.value?.editableFields.includes("campusId") && write.value,
);

async function load() {
  person.value = await result(api.GET("/api/people/{id}", { params }));
  if (person.value.canInvite)
    invitation.value = await result(
      api.GET("/api/people/{id}/invitation", { params }),
    );
  if (history.value) await showHistory();
  if (activity.value) await showActivity();
}
void run(async () => {
  directory.value = await result(api.GET("/api/directory"));
  await load();
});
function begin() {
  if (!person.value) return;
  form.value = Object.fromEntries(
    person.value.editableFields.map((field) => [
      field,
      person.value?.[field] ?? null,
    ]),
  );
  dialog.value = "edit";
}
function save() {
  return run(async () => {
    const body = dto.personPatch.parse(
      Object.fromEntries(
        Object.entries(form.value).map(([field, value]) => [
          field,
          value || null,
        ]),
      ),
    );
    await result(api.PATCH("/api/people/{id}", { params, body }));
    dialog.value = "";
    await load();
  }, "common.saved");
}
function changeArchive() {
  if (!person.value?.archivedAt && !window.confirm("Diese Person archivieren?"))
    return;
  return run(async () => {
    await result(
      api.PATCH("/api/people/{id}/archive", {
        params,
        body: { archived: !person.value?.archivedAt },
      }),
    );
    await load();
  }, "common.saved");
}
function invite() {
  if (
    invitation.value?.requiresVerification &&
    session.can("access.manage") &&
    !window.confirm(
      "Hast du geprüft, dass diese E-Mail-Adresse der Person gehört?",
    )
  )
    return;
  return run(async () => {
    invitation.value = await result(
      api.POST("/api/people/{id}/invitation", { params }),
    );
  }, "common.saved");
}
function openPicker(mode: "relation" | "merge") {
  return run(async () => {
    people.value = (await result(api.GET("/api/people"))).filter(
      (row) => row.id !== id,
    );
    sourceId.value = "";
    selected.value = [];
    relation.value.targetId = "";
    dialog.value = mode;
  });
}
function relate() {
  return run(async () => {
    await result(
      api.POST("/api/people/{id}/relationships", {
        params,
        body: relation.value,
      }),
    );
    dialog.value = "";
    await load();
  }, "common.saved");
}
function archiveRelation(relationId: string) {
  return run(async () => {
    await result(
      api.PATCH("/api/people/{id}/relationships/{relationId}/archive", {
        params: { path: { id, relationId } },
      }),
    );
    await load();
  }, "common.saved");
}
function merge() {
  return run(async () => {
    await result(
      api.POST("/api/people/{id}/merge", {
        params,
        body: { sourceId: sourceId.value, takeFromSource: selected.value },
      }),
    );
    dialog.value = "";
    await load();
  }, "common.saved");
}
async function showHistory() {
  history.value = await result(api.GET("/api/people/{id}/history", { params }));
}
async function showActivity() {
  activity.value = await result(
    api.GET("/api/people/{id}/activity", { params }),
  );
}
function display(
  row: z.infer<typeof dto.person> | undefined,
  field: PersonField,
) {
  if (field === "campusId")
    return (
      directory.value?.campuses.find((item) => item.id === row?.campusId)
        ?.name ?? ""
    );
  if (field === "statusId")
    return (
      directory.value?.statuses.find((item) => item.id === row?.statusId)
        ?.name ?? ""
    );
  return row?.[field] ?? "";
}
</script>

<template>
  <PageHeading :title="title ?? $t('person.detail')" detail>
    <template #breadcrumb>
      <RouterLink to="/personen">{{ $t("person.title") }}</RouterLink>
    </template>
    <q-btn
      v-if="write && person?.editableFields.length"
      color="primary"
      no-caps
      :label="$t('common.edit')"
      @click="begin"
    />
    <q-btn
      v-if="write && person?.canArchive"
      color="primary"
      outline
      no-caps
      :label="$t(person.archivedAt ? 'common.restore' : 'common.archive')"
      @click="changeArchive"
    />
  </PageHeading>
  <div class="stack detail-sections">
    <Feedback v-if="!dialog" :error="error" :busy="busy" :notice="notice" />
    <template v-if="person">
      <section class="panel">
        <p v-if="person.archivedAt" class="pill ARCHIVED">
          {{ $t("common.archived") }}
        </p>
        <dl class="gp-dl">
          <div v-for="field in profileFields" :key="field">
            <dt>{{ $t("person." + field) }}</dt>
            <dd>{{ display(person, field) || "—" }}</dd>
          </div>
        </dl>
        <q-btn
          v-if="write && !person.archivedAt && session.has('person.merge')"
          outline
          no-caps
          color="primary"
          :label="$t('person.merge')"
          @click="openPicker('merge')"
        />
      </section>
      <section
        v-if="person.relationships.length || canLink"
        class="panel stack"
      >
        <div class="toolbar">
          <h2>{{ $t("person.relations") }}</h2>
          <q-btn
            v-if="canLink"
            outline
            color="primary"
            no-caps
            :label="$t('person.link')"
            @click="openPicker('relation')"
          />
        </div>
        <ul v-if="person.relationships.length">
          <li v-for="item in person.relationships" :key="item.id">
            {{ $t("person." + item.kind) }} ·
            <RouterLink :to="'/personen/' + item.person.id"
              >{{ item.person.firstName }}
              {{ item.person.lastName }}</RouterLink
            >
            <q-btn
              v-if="canLink"
              flat
              no-caps
              :label="$t('common.remove')"
              @click="archiveRelation(item.id)"
            />
          </li>
        </ul>
        <p v-else class="muted">{{ $t("common.empty") }}</p>
      </section>
      <section v-if="person.canInvite" class="panel stack">
        <h2>{{ $t("person.invitations") }}</h2>
        <p v-if="invitation">
          {{ invitation.email }} · {{ $t("state." + invitation.state) }}
          <template v-if="invitation.createdAt">
            · {{ dateTime(invitation.createdAt) }}
          </template>
        </p>
        <p v-else class="muted">{{ $t("person.noInvitation") }}</p>
        <div
          v-if="
            write &&
            person.email &&
            ((invitation?.state !== 'ACCEPTED' &&
              invitation?.state !== 'VERIFICATION_REQUIRED') ||
              (invitation?.requiresVerification &&
                session.can('access.manage')))
          "
        >
          <q-btn
            outline
            color="primary"
            no-caps
            :label="
              $t(
                invitation
                  ? 'person.resendInvitation'
                  : 'person.sendInvitation',
              )
            "
            @click="invite"
          />
        </div>
      </section>
      <section
        v-if="
          session.has('group.read') ||
          session.has('service.read') ||
          session.has('service.assign')
        "
        class="panel stack"
      >
        <div class="toolbar">
          <h2>{{ $t("person.activity") }}</h2>
          <q-btn
            flat
            no-caps
            :label="$t('person.showActivity')"
            @click="run(showActivity)"
          />
        </div>
        <template v-if="activity">
          <div v-if="activity.memberships.length">
            <h3>{{ $t("person.memberships") }}</h3>
            <ul>
              <li
                v-for="membership in activity.memberships"
                :key="membership.id"
              >
                {{ membership.groupName }} · {{ membership.roleName }} ·
                {{ $t("state." + membership.state) }}
                <span class="muted">
                  · {{ $t("group.validFrom") }} {{ membership.validFrom }}
                  <template v-if="membership.validTo">
                    – {{ membership.validTo }}</template
                  >
                </span>
              </li>
            </ul>
          </div>
          <div v-if="activity.assignments.length">
            <h3>{{ $t("person.assignments") }}</h3>
            <ul>
              <li
                v-for="assignment in activity.assignments"
                :key="assignment.id"
              >
                <RouterLink
                  v-if="assignment.eventId"
                  :to="'/events/' + assignment.eventId"
                >
                  {{ assignment.title }}
                </RouterLink>
                <span v-else>{{ assignment.title }}</span>
                · {{ dateTime(assignment.startsAt) }} ·
                {{ assignment.serviceName }} ·
                {{ $t("service.position", { number: assignment.number }) }} ·
                {{ $t("state." + assignment.state) }}
              </li>
            </ul>
          </div>
          <p
            v-if="!activity.memberships.length && !activity.assignments.length"
            class="muted"
          >
            {{ $t("common.empty") }}
          </p>
        </template>
      </section>
      <section class="panel stack">
        <div class="toolbar">
          <h2>{{ $t("common.history") }}</h2>
          <q-btn
            flat
            no-caps
            :label="$t('admin.show')"
            @click="run(showHistory)"
          />
        </div>
        <AuditHistory v-if="history" :entries="history" />
      </section>
      <AbsencePanel
        v-if="
          !person.archivedAt &&
          (session.actor?.personId === person.id || session.has('absence.edit'))
        "
        :key="person.id"
        :person-id="person.id"
        :writable="write"
        :show-reason="
          session.actor?.personId === person.id ||
          Object.hasOwn(person, 'leaderNote')
        "
      />
    </template>
  </div>
  <q-dialog v-model="dialogOpen">
    <q-card class="dialog-panel stack">
      <Feedback :error="error" :busy="busy" />
      <form
        v-if="dialog === 'edit' && person"
        id="person-action-form"
        class="stack"
        @submit.prevent="save"
      >
        <h2>{{ $t("common.edit") }}</h2>
        <PersonFields
          v-model="form"
          :fields="person.editableFields"
          :campuses="directory?.campuses ?? []"
          :statuses="directory?.statuses ?? []"
        />
      </form>
      <form
        v-else-if="dialog === 'relation'"
        id="person-action-form"
        class="stack"
        @submit.prevent="relate"
      >
        <h2>{{ $t("person.link") }}</h2>
        <label class="field"
          >{{ $t("person.relationPerson") }}
          <select v-model="relation.targetId" required>
            <option value="">{{ $t("common.choose") }}</option>
            <option v-for="item in people" :key="item.id" :value="item.id">
              {{ item.firstName }} {{ item.lastName }}
            </option>
          </select>
        </label>
        <label class="field"
          >{{ $t("person.relationKind") }}
          <select v-model="relation.kind">
            <option
              v-for="kind in dto.relationKind.options"
              :key="kind"
              :value="kind"
            >
              {{ $t("person." + kind) }}
            </option>
          </select></label
        >
      </form>
      <form
        v-else-if="dialog === 'merge'"
        id="person-action-form"
        class="stack"
        @submit.prevent="merge"
      >
        <h2>{{ $t("person.merge") }}</h2>
        <p>{{ $t("person.mergeHelp") }}</p>
        <p>
          <strong>{{ $t("person.keep") }}</strong> · {{ title }}
        </p>
        <label class="field"
          >{{ $t("person.source") }}
          <select v-model="sourceId" required @change="selected = []">
            <option value="">{{ $t("common.choose") }}</option>
            <option v-for="item in people" :key="item.id" :value="item.id">
              {{ item.firstName }} {{ item.lastName }}
            </option>
          </select>
        </label>
        <div v-if="source" class="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{{ $t("access.field") }}</th>
                <th>{{ $t("person.keep") }}</th>
                <th>{{ $t("person.source") }}</th>
                <th>{{ $t("person.select") }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="field in conflicts" :key="field">
                <td>{{ $t("person." + field) }}</td>
                <td>{{ display(person, field) || "—" }}</td>
                <td>{{ display(source, field) || "—" }}</td>
                <td>
                  <input
                    v-model="selected"
                    type="checkbox"
                    :aria-label="
                      $t('person.select') + ' ' + $t('person.' + field)
                    "
                    :value="field"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </form>
      <div class="actions">
        <q-btn
          v-if="dialog"
          type="submit"
          form="person-action-form"
          no-caps
          color="primary"
          :label="$t(dialog === 'merge' ? 'person.mergeAction' : 'common.save')"
          :disable="busy || (dialog === 'merge' && !sourceId)"
        />
        <q-btn flat no-caps :label="$t('common.cancel')" @click="dialog = ''" />
      </div>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.detail-sections {
  gap: var(--space-8);
}
.detail-sections > .panel + .panel {
  margin-top: 0;
}
.gp-dl + .q-btn,
.pill + .gp-dl {
  margin-top: var(--space-3);
}
dd {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

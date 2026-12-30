<script setup lang="ts">
import SearchSelect from "../components/SearchSelect.vue";
import { personChoices } from "../option-search";
import {
  type PersonField,
  personFields,
  personPatch,
  relationKind,
} from "@gemeinde/contracts/people";
import { keysOf } from "@gemeinde/foundation";
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import { displayField } from "../person-display";
import { useSession } from "../session";
import { useTask } from "../task";
import Feedback from "../components/Feedback.vue";
import FormActions from "../components/FormActions.vue";
import AbsencePanel from "../components/AbsencePanel.vue";
import PageHeading from "../components/PageHeading.vue";
import PersonFields from "../components/PersonFields.vue";
import AuditHistory from "../components/AuditHistory.vue";
import PersonActivity from "../components/person/PersonActivity.vue";
import PersonInvitation from "../components/person/PersonInvitation.vue";
import PersonMergeFields from "../components/person/PersonMergeFields.vue";
import type {
  AuditEntry,
  Directory,
  PersonDetail,
  PersonLabel,
  RelationshipInput,
} from "../types";

const id = String(useRoute().params.id);
const params = { path: { id } };
const personPath = "/api/people/{id}";
const router = useRouter();
const session = useSession();
const { t } = useI18n();
const ask = useConfirm();
const { run, error, busy, notice } = useTask();
/** Runs a change, then reloads the person and confirms the save. */
const change = (callback: () => Promise<void>) =>
  run(async () => {
    await callback();
    await load();
  }, "common.saved");
const person = ref<PersonDetail>();
const directory = ref<Directory>();
const people = ref<PersonLabel[]>([]);
const history = ref<AuditEntry[]>();
/** Counts saves so that child sections reload what they show. */
const revision = ref(0);
const dialog = ref<"" | "edit" | "relation" | "merge">("");
const dialogOpen = computed({
  get: () => !!dialog.value,
  set: (open: boolean) => {
    if (!open) dialog.value = "";
  },
});
const form = ref<Partial<Record<PersonField, string | null>>>({});
const relation = ref<RelationshipInput>({
  targetId: "",
  kind: "PARENT",
});
const sourceId = ref("");
const selected = ref<PersonField[]>([]);
const fields = keysOf(personFields);
const profileFields = computed(() =>
  fields.filter(
    (field) =>
      field !== "firstName" &&
      field !== "lastName" &&
      person.value &&
      Object.hasOwn(person.value, field),
  ),
);
const title = computed(() =>
  person.value
    ? person.value.firstName + " " + person.value.lastName
    : undefined,
);
const write = computed(() => !session.readOnly);
const canLink = computed(
  () => person.value?.editableFields.includes("campusId") && write.value,
);
const own = computed(() => session.actor?.personId === person.value?.id);

async function load() {
  person.value = await result(api.GET(personPath, { params }));
  revision.value++;
  if (history.value) await showHistory();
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
const actions = {
  edit: async () => {
    const body = personPatch.parse(
      Object.fromEntries(
        Object.entries(form.value).map(([field, value]) => [
          field,
          value || null,
        ]),
      ),
    );
    await result(api.PATCH(personPath, { params, body }));
  },
  relation: async () => {
    await result(
      api.POST("/api/people/{id}/relationships", {
        params,
        body: relation.value,
      }),
    );
  },
  merge: async () => {
    await result(
      api.POST("/api/people/{id}/merge", {
        params,
        body: { sourceId: sourceId.value, takeFromSource: selected.value },
      }),
    );
  },
};
function submitDialog() {
  const mode = dialog.value;
  if (!mode) return;
  return change(async () => {
    await actions[mode]();
    dialog.value = "";
  });
}
async function remove() {
  const confirmed = await ask({
    title: t("person.deleteTitle"),
    message: t("person.deleteMessage", { name: title.value }),
    action: t("person.deleteAction"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(api.DELETE(personPath, { params }));
    await router.push("/personen");
  });
}
async function changeArchive() {
  if (
    !person.value?.archivedAt &&
    !(await ask({
      title: t("person.archiveTitle"),
      message: t("person.archiveMessage"),
      action: t("common.archive"),
      danger: true,
    }))
  )
    return;
  await change(async () => {
    await result(
      api.PATCH("/api/people/{id}/archive", {
        params,
        body: { archived: !person.value?.archivedAt },
      }),
    );
  });
}
function openPicker(mode: "relation" | "merge") {
  return run(async () => {
    people.value = (await result(api.GET("/api/people/names"))).filter(
      (row) => row.id !== id,
    );
    sourceId.value = "";
    selected.value = [];
    relation.value.targetId = "";
    dialog.value = mode;
  });
}
function archiveRelation(relationId: string) {
  return change(async () => {
    await result(
      api.PATCH("/api/people/{id}/relationships/{relationId}/archive", {
        params: { path: { id, relationId } },
      }),
    );
  });
}
async function showHistory() {
  history.value = await result(api.GET("/api/people/{id}/history", { params }));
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
      v-if="write && person?.canDisclose"
      color="primary"
      outline
      no-caps
      :label="$t('disclosure.open')"
      :to="'/personen/' + id + '/auskunft'"
    />
    <q-btn
      v-if="write && person?.canArchive"
      color="primary"
      outline
      no-caps
      :label="$t(person.archivedAt ? 'common.restore' : 'common.archive')"
      @click="changeArchive"
    />
    <q-btn
      v-if="write && person?.canDelete"
      color="negative"
      outline
      no-caps
      :label="$t('person.deleteAction')"
      @click="remove"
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
            <dd>{{ displayField(directory, person, field) || "—" }}</dd>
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
      <PersonInvitation
        v-if="person.canInvite"
        :person-id="person.id"
        :email="person.email"
        :writable="write"
        :revision="revision"
        :run="run"
      />
      <PersonActivity
        v-if="session.hasAny(['group.read', 'service.read', 'service.assign'])"
        :person-id="person.id"
        :revision="revision"
        :run="run"
      />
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
        v-if="!person.archivedAt && (own || session.has('absence.edit'))"
        :key="person.id"
        :person-id="person.id"
        :writable="write"
        :show-reason="own || Object.hasOwn(person, 'leaderNote')"
      />
    </template>
  </div>
  <q-dialog v-model="dialogOpen">
    <q-card class="dialog-panel stack">
      <Feedback :error="error" :busy="busy" />
      <form class="stack" @submit.prevent="submitDialog">
        <template v-if="dialog === 'edit' && person">
          <h2>{{ $t("common.edit") }}</h2>
          <PersonFields
            v-model="form"
            :fields="person.editableFields"
            :campuses="directory?.campuses ?? []"
            :statuses="directory?.statuses ?? []"
          />
        </template>
        <template v-else-if="dialog === 'relation'">
          <h2>{{ $t("person.link") }}</h2>
          <SearchSelect
            v-model="relation.targetId"
            :label="$t('person.relationPerson')"
            :choices="personChoices(people)"
            required
          />
          <label class="field"
            >{{ $t("person.relationKind") }}
            <select v-model="relation.kind">
              <option
                v-for="kind in relationKind.options"
                :key="kind"
                :value="kind"
              >
                {{ $t("person." + kind) }}
              </option>
            </select></label
          >
        </template>
        <PersonMergeFields
          v-else-if="dialog === 'merge' && person"
          v-model:source-id="sourceId"
          v-model:selected="selected"
          :person="person"
          :people="people"
          :title="title"
          :directory="directory"
          :run="run"
        />
        <FormActions
          :label="$t(dialog === 'merge' ? 'person.mergeAction' : 'common.save')"
          :busy="busy"
          :disabled="dialog === 'merge' && !sourceId"
          cancelable
          @cancel="dialog = ''"
        />
      </form>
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

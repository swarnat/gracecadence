<script setup lang="ts">
import SearchSelect from "../components/SearchSelect.vue";
import {
  type PersonField,
  personFields,
  personInput,
} from "@gemeinde/contracts/people";
import { keysOf } from "@gemeinde/foundation";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { api, result, saveDownload } from "../api";
import { useConfirm } from "../confirm";
import { useLatest } from "../latest";
import { roleNames } from "../role-names";
import { useSession } from "../session";
import { useTask } from "../task";
import Feedback from "../components/Feedback.vue";
import FormActions from "../components/FormActions.vue";
import FormDialog from "../components/FormDialog.vue";
import ImportDialog from "../components/ImportDialog.vue";
import PageHeading from "../components/PageHeading.vue";
import PersonFields from "../components/PersonFields.vue";
import type {
  Directory,
  Group,
  PeopleQuery,
  Person,
  SavedView,
} from "../types";
const session = useSession();
const router = useRouter();
const { error, busy, notice, run } = useTask();
const { t } = useI18n();
const confirm = useConfirm();
const directory = ref<Directory>();
const groups = ref<Group[]>([]);
const roles = computed(() => roleNames(groups.value));
const people = ref<Person[]>([]);
const views = ref<SavedView[]>([]);
const filters = ref<PeopleQuery>({});
const selectedView = ref("");
const columns = ref<PersonField[]>([
  "firstName",
  "lastName",
  "email",
  "campusId",
  "statusId",
]);
const search = ref("");
const savedName = ref("");
const create = ref(false);
const importing = ref(false);
const form = ref<Partial<Record<PersonField, string | null>>>({});
const write = computed(() => !session.readOnly);
const fields = keysOf(personFields);
const allowedColumns = computed(() =>
  fields.filter((field) => session.has("person.read", personFields[field])),
);
const editFields = computed(() =>
  fields.filter((field) => session.has("person.edit", personFields[field])),
);
const chosenColumns = computed(() =>
  columns.value.filter((field) => allowedColumns.value.includes(field)),
);
const showName = computed(
  () =>
    !chosenColumns.value.includes("firstName") &&
    !chosenColumns.value.includes("lastName"),
);

const peopleQuery = useLatest((signal) =>
  result(api.GET("/api/people", { params: { query: filters.value }, signal })),
);
async function load() {
  const rows = await peopleQuery.run();
  if (rows) people.value = rows;
}
const loadViews = () => result(api.GET("/api/people/views"));
void run(async () => {
  const [info, visibleGroups, saved] = await Promise.all([
    result(api.GET("/api/directory")),
    result(api.GET("/api/groups")),
    loadViews(),
  ]);
  directory.value = info;
  groups.value = visibleGroups;
  views.value = saved;
  await load();
});
watch(
  filters,
  () => {
    void run(load);
  },
  { deep: true },
);

function display(row: Person, field: PersonField) {
  if (field === "campusId")
    return directory.value?.campuses.find((item) => item.id === row.campusId)
      ?.name;
  if (field === "statusId")
    return directory.value?.statuses.find((item) => item.id === row.statusId)
      ?.name;
  return row[field] ?? "";
}
function chooseView() {
  const view = views.value.find((item) => item.id === selectedView.value);
  if (!view) return;
  filters.value = { ...view.filters };
  search.value = view.filters.q ?? "";
  columns.value = [...view.columns];
  savedName.value = view.name;
}
function saveView() {
  return run(async () => {
    const view = await result(
      api.POST("/api/people/views", {
        body: {
          name: savedName.value,
          columns: columns.value,
          filters: filters.value,
        },
      }),
    );
    views.value = await loadViews();
    selectedView.value = view.id;
  }, "common.saved");
}
async function archiveView() {
  const confirmed = await confirm({
    title: t("person.archiveViewTitle"),
    message: t("person.archiveViewMessage", { name: savedName.value }),
    action: t("common.archive"),
    danger: true,
  });
  if (!confirmed) return;
  return run(async () => {
    await result(
      api.PATCH("/api/people/views/{id}/archive", {
        params: { path: { id: selectedView.value } },
      }),
    );
    selectedView.value = "";
    savedName.value = "";
    views.value = await loadViews();
  }, "common.saved");
}
function save() {
  return run(async () => {
    const body = personInput.parse(
      Object.fromEntries(
        Object.entries(form.value).map(([field, value]) => [
          field,
          value || null,
        ]),
      ),
    );
    const row = await result(api.POST("/api/people", { body }));
    create.value = false;
    await router.push("/personen/" + row.id);
  });
}
function download() {
  return run(async () => {
    const text = await result(
      api.GET("/api/people/export.csv", {
        params: { query: filters.value },
        parseAs: "text",
      }),
    );
    saveDownload(
      new Blob([text], { type: "text/csv;charset=utf-8" }),
      "personen.csv",
    );
  });
}
</script>

<template>
  <PageHeading :title="$t('person.title')" :summary="$t('person.summary')">
    <q-btn
      v-if="write && session.has('person.export')"
      outline
      no-caps
      color="primary"
      :label="$t('person.export')"
      @click="download"
    />
    <q-btn
      v-if="write && session.has('person.import')"
      outline
      no-caps
      color="primary"
      :label="$t('person.import')"
      @click="importing = true"
    />
    <q-btn
      v-if="write && session.has('person.edit')"
      color="primary"
      no-caps
      :label="$t('person.new')"
      @click="
        form = {};
        create = true;
      "
    />
  </PageHeading>
  <div class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <section class="panel stack">
      <form class="stack" @submit.prevent="filters.q = search || undefined">
        <div class="gp-filter">
          <label class="field"
            >{{ $t("person.search") }} <input v-model="search" type="search"
          /></label>
          <label v-if="allowedColumns.includes('campusId')" class="field"
            >{{ $t("person.campusId") }}
            <select v-model="filters.campusId">
              <option :value="undefined">{{ $t("common.all") }}</option>
              <option
                v-for="item in directory?.campuses"
                :key="item.id"
                :value="item.id"
              >
                {{ item.name }}
              </option>
            </select>
          </label>
          <label v-if="allowedColumns.includes('statusId')" class="field"
            >{{ $t("person.statusId") }}
            <select v-model="filters.statusId">
              <option :value="undefined">{{ $t("common.all") }}</option>
              <option
                v-for="item in directory?.statuses"
                :key="item.id"
                :value="item.id"
              >
                {{ item.name }}
              </option>
            </select>
          </label>
          <SearchSelect
            v-if="groups.length"
            :model-value="filters.groupId ?? ''"
            :label="$t('nav.groups')"
            :choices="[{ id: '', name: $t('common.all') }, ...groups]"
            @update:model-value="filters.groupId = $event || undefined"
          />
          <label v-if="roles.length" class="field"
            >{{ $t("person.role") }}
            <select v-model="filters.role">
              <option :value="undefined">{{ $t("common.all") }}</option>
              <option v-for="name in roles" :key="name" :value="name">
                {{ name }}
              </option>
            </select>
          </label>
        </div>
        <div class="actions">
          <q-btn
            color="primary"
            outline
            type="submit"
            no-caps
            :label="$t('common.search')"
          />
          <label v-if="session.has('person.archive')" class="check"
            ><input
              v-model="filters.archived"
              type="checkbox"
              true-value="true"
              false-value="false"
            />
            {{ $t("person.showArchive") }}</label
          >
        </div>
      </form>
      <details>
        <summary>{{ $t("person.fields") }} · {{ $t("person.view") }}</summary>
        <div class="stack column-settings">
          <div class="actions">
            <label v-for="field in allowedColumns" :key="field" class="check"
              ><input v-model="columns" type="checkbox" :value="field" />
              {{ $t("person." + field) }}</label
            >
          </div>
          <div class="fields">
            <label class="field"
              >{{ $t("person.view") }}
              <select v-model="selectedView" @change="chooseView">
                <option value="">{{ $t("common.none") }}</option>
                <option v-for="view in views" :key="view.id" :value="view.id">
                  {{ view.name }}
                </option>
              </select></label
            >
            <label v-if="write" class="field"
              >{{ $t("person.viewName") }} <input v-model="savedName"
            /></label>
          </div>
          <div v-if="write" class="actions">
            <q-btn
              color="primary"
              outline
              no-caps
              :disable="!savedName || busy"
              :label="$t('person.saveView')"
              @click="saveView"
            /><q-btn
              v-if="selectedView"
              flat
              no-caps
              :label="$t('common.archive')"
              @click="archiveView"
            />
          </div>
        </div>
      </details>
    </section>
    <section class="panel table-scroll">
      <p v-if="!people.length && !busy" class="muted">
        {{ $t("common.empty") }}
      </p>
      <table v-else>
        <thead>
          <tr>
            <th v-if="showName">{{ $t("common.name") }}</th>
            <th v-for="field in chosenColumns" :key="field">
              {{ $t("person." + field) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in people" :key="row.id">
            <td v-if="showName">
              <RouterLink :to="'/personen/' + row.id"
                >{{ row.firstName }} {{ row.lastName }}</RouterLink
              >
            </td>
            <td v-for="field in chosenColumns" :key="field">
              <RouterLink
                v-if="field === 'firstName' || field === 'lastName'"
                :to="'/personen/' + row.id"
                >{{ display(row, field) }}</RouterLink
              >
              <span v-else>{{ display(row, field) }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </div>
  <FormDialog v-model="create" :busy="busy">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t("person.new") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <PersonFields
          v-model="form"
          :fields="editFields"
          :campuses="directory?.campuses ?? []"
          :statuses="directory?.statuses ?? []"
        />
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="create = false"
        />
      </form>
    </q-card>
  </FormDialog>
  <FormDialog v-model="importing"
    ><ImportDialog
      @cancel="importing = false"
      @saved="
        importing = false;
        run(load, 'person.imported');
      "
  /></FormDialog>
</template>

<style scoped>
.column-settings {
  margin-top: var(--space-3);
}
</style>

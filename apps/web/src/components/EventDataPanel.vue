<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import { api, result } from "../api";
import { activeValues, defaultValues, displayFields } from "../event-fields";
import { useSession } from "../session";
import { useTask } from "../task";
import ArchivedValueChecks from "./ArchivedValueChecks.vue";
import EventEntriesTable from "./EventEntriesTable.vue";
import EventFieldInputs from "./EventFieldInputs.vue";
import FormActions from "./FormActions.vue";
import FormDialog from "./FormDialog.vue";
import EventFieldValues from "./EventFieldValues.vue";
import Feedback from "./Feedback.vue";
import type { EventData, EventEntry, FieldValues } from "../types";
const props = defineProps<{ eventId: string }>();
/** Links to what is missing open the form at once. */
const editing = useRoute().query.zusatzinfos !== undefined;
const session = useSession();
const params = { path: { id: props.eventId } };
const { run, busy, error, notice } = useTask();
const savedNotice = "common.saved";
const customData = "/api/events/{id}/custom-data";
const data = ref<EventData>();
const selection = ref("");
const entries = ref<EventEntry[]>([]);
const page = ref(1);
const hasMore = ref(false);
const archived = ref(false);
const title = ref("");
const values = ref<FieldValues>({});
const clearHidden = ref<string[]>([]);
const focused = ref<EventEntry>();
const mode = ref<"event" | "entry" | "detail">();
const open = computed({
  get: () => !!mode.value,
  set: (shown) => {
    if (!shown) mode.value = undefined;
  },
});
const type = computed(() => data.value?.type);
const editable = computed(() => !!data.value?.canEdit && !session.readOnly);
const eventFields = computed(() => type.value?.eventFields ?? []);
const visibleEventValues = computed(() =>
  displayFields(eventFields.value, data.value?.values ?? {}),
);
const columns = computed(
  () =>
    type.value?.entryFields.filter(
      (field) => field.inList && !field.archived,
    ) ?? [],
);

async function loadData() {
  data.value = await result(api.GET(customData, { params }));
  selection.value = data.value.type?.id ?? "";
}

async function loadEntries() {
  if (!type.value?.entriesEnabled) {
    if (mode.value === "entry" || mode.value === "detail")
      mode.value = undefined;
    entries.value = [];
    hasMore.value = false;
    return;
  }
  const resultPage = await result(
    api.GET("/api/events/{id}/entries", {
      params: {
        ...params,
        query: {
          page: String(page.value),
          archived: archived.value ? "true" : undefined,
        },
      },
    }),
  );
  entries.value = resultPage.entries;
  hasMore.value = resultPage.hasMore;
}

function reload() {
  return run(async () => {
    await loadData();
    await loadEntries();
  });
}
void reload().then(() => {
  if (editing && editable.value && eventFields.value.length) editEventValues();
});

function assignType() {
  const current = data.value;
  if (!current) return;
  return run(async () => {
    data.value = await result(
      api.PATCH("/api/events/{id}/type", {
        params,
        body: { typeId: selection.value || null, revision: current.revision },
      }),
    );
    page.value = 1;
    await loadEntries();
  }, savedNotice);
}

function editEventValues() {
  error.value = "";
  // Whatever was saved before counts, also fields that were left empty.
  values.value = data.value?.filled
    ? { ...data.value.values }
    : defaultValues(eventFields.value);
  clearHidden.value = [];
  mode.value = "event";
}

function saveEventValues() {
  const current = data.value;
  const structure = current?.type;
  if (!current || !structure) return;
  return run(async () => {
    data.value = await result(
      api.PATCH(customData, {
        params,
        body: {
          typeId: structure.id,
          typeRevision: structure.revision,
          revision: current.revision,
          values: activeValues(
            structure.eventFields,
            values.value,
            clearHidden.value,
          ),
        },
      }),
    );
    mode.value = undefined;
  }, savedNotice);
}

function entryParams(entryId: string) {
  return { path: { ...params.path, entryId } };
}

function openEntry(entryId: string) {
  return run(async () => {
    const [current, entry] = await Promise.all([
      result(api.GET(customData, { params })),
      result(
        api.GET("/api/events/{id}/entries/{entryId}", {
          params: entryParams(entryId),
        }),
      ),
    ]);
    data.value = current;
    focused.value = entry;
    mode.value = "detail";
  });
}

function editEntry(entry?: EventEntry) {
  error.value = "";
  focused.value = entry;
  title.value = entry?.title ?? "";
  values.value = entry
    ? { ...entry.values }
    : defaultValues(type.value?.entryFields ?? []);
  clearHidden.value = [];
  mode.value = "entry";
}

function saveEntry() {
  const structure = type.value;
  const entry = focused.value;
  if (!structure) return;
  return run(async () => {
    const body = {
      typeId: structure.id,
      typeRevision: structure.revision,
      title: title.value,
      values: activeValues(
        structure.entryFields,
        values.value,
        clearHidden.value,
      ),
    };
    focused.value = entry
      ? await result(
          api.PATCH("/api/events/{id}/entries/{entryId}", {
            params: entryParams(entry.id),
            body: { ...body, revision: entry.revision },
          }),
        )
      : await result(api.POST("/api/events/{id}/entries", { params, body }));
    mode.value = "detail";
    if (!entry) {
      page.value = 1;
      archived.value = false;
    }
    await loadData();
    await loadEntries();
  }, savedNotice);
}

function changeArchive() {
  const entry = focused.value;
  if (!entry) return;
  return run(async () => {
    await result(
      api.PATCH("/api/events/{id}/entries/{entryId}/archive", {
        params: entryParams(entry.id),
        body: { archived: !entry.archivedAt, revision: entry.revision },
      }),
    );
    mode.value = undefined;
    page.value = 1;
    await loadEntries();
  }, savedNotice);
}

function changePage(next: number) {
  page.value = next;
  return reload();
}
</script>

<template>
  <Feedback v-if="!mode" :error="error" :busy="busy" :notice="notice" />
  <div v-if="error && !mode" class="actions">
    <q-btn
      flat
      no-caps
      :label="$t('common.refresh')"
      :disable="busy"
      @click="reload"
    />
  </div>
  <section v-if="data" class="panel stack" aria-labelledby="event-custom-data">
    <div class="toolbar">
      <h2 id="event-custom-data">{{ $t("events.data.title") }}</h2>
      <q-btn
        v-if="editable && eventFields.some((field) => !field.archived)"
        flat
        no-caps
        color="primary"
        :label="$t('events.data.edit')"
        :disable="busy"
        @click="editEventValues"
      />
    </div>
    <form
      v-if="data.canChangeType && data.types.length"
      class="actions type-form"
      @submit.prevent="assignType"
    >
      <label class="field"
        >{{ $t("events.data.type") }}
        <select v-model="selection" :disabled="busy">
          <option value="">{{ $t("events.data.noType") }}</option>
          <option v-for="item in data.types" :key="item.id" :value="item.id">
            {{ item.name }}
          </option>
        </select>
      </label>
      <q-btn
        outline
        no-caps
        color="primary"
        type="submit"
        :label="$t('events.data.applyType')"
        :disable="busy || selection === (type?.id ?? '')"
      />
    </form>
    <p v-else-if="type" class="muted">
      {{ $t("events.data.typeName", { name: type.name }) }}
    </p>
    <div v-else class="stack">
      <p class="muted">{{ $t("events.data.untyped") }}</p>
      <RouterLink
        v-if="editable && session.can('settings.manage')"
        to="/verwaltung/veranstaltungstypen"
        >{{ $t("events.data.createType") }}</RouterLink
      >
    </div>
    <EventFieldValues :fields="visibleEventValues" />
    <p
      v-if="
        type &&
        eventFields.some((field) => !field.archived) &&
        !visibleEventValues.length
      "
      class="muted"
    >
      {{ $t("events.data.empty") }}
    </p>
  </section>
  <EventEntriesTable
    v-if="type?.entriesEnabled"
    v-model:archived="archived"
    :label="type.entryLabel"
    :entries="entries"
    :columns="columns"
    :page="page"
    :has-more="hasMore"
    :editable="editable"
    :busy="busy"
    @open="openEntry"
    @add="editEntry()"
    @page="changePage"
  />

  <FormDialog v-model="open" :busy="busy">
    <q-card v-if="type" class="dialog-panel stack">
      <Feedback :error="error" :busy="busy" :notice="notice" />
      <form
        v-if="mode === 'event'"
        class="stack"
        @submit.prevent="saveEventValues"
      >
        <h2>{{ $t("events.data.edit") }}</h2>
        <EventFieldInputs v-model="values" :fields="type.eventFields" />
        <ArchivedValueChecks
          v-model="clearHidden"
          :fields="type.eventFields"
          :values="values"
        />
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="open = false"
        />
      </form>
      <form
        v-else-if="mode === 'entry'"
        class="stack"
        @submit.prevent="saveEntry"
      >
        <h2>
          {{ $t(focused ? "events.data.editEntry" : "events.data.addEntry") }}
        </h2>
        <label class="field"
          >{{ $t("events.data.entryTitle") }}
          <input v-model="title" required maxlength="150"
        /></label>
        <EventFieldInputs v-model="values" :fields="type.entryFields" />
        <ArchivedValueChecks
          v-model="clearHidden"
          :fields="type.entryFields"
          :values="values"
        />
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="mode = focused ? 'detail' : undefined"
        />
      </form>
      <template v-else-if="mode === 'detail' && focused">
        <h2>{{ focused.title }}</h2>
        <p v-if="focused.archivedAt" class="muted">
          {{ $t("common.archived") }}
        </p>
        <EventFieldValues
          :fields="displayFields(type.entryFields, focused.values)"
        />
        <div class="actions">
          <q-btn
            flat
            no-caps
            :label="$t('common.close')"
            :disable="busy"
            @click="open = false"
          />
          <q-btn
            v-if="editable && !focused.archivedAt"
            outline
            no-caps
            color="primary"
            :label="$t('events.data.editEntry')"
            :disable="busy"
            @click="editEntry(focused)"
          />
          <q-btn
            v-if="editable"
            flat
            no-caps
            :label="
              $t(focused.archivedAt ? 'common.restore' : 'common.archive')
            "
            :disable="busy"
            @click="changeArchive"
          />
        </div>
      </template>
    </q-card>
  </FormDialog>
</template>

<style scoped>
.type-form {
  align-items: flex-end;
}
.type-form label {
  width: min(100%, 23rem);
}
</style>

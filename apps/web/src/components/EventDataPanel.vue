<script setup lang="ts">
import { computed, ref } from "vue";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import {
  activeValues,
  displayFields,
  displayValue,
  type FieldValues,
} from "../event-fields";
import { useSession } from "../session";
import { useTask } from "../task";
import EventFieldInputs from "./EventFieldInputs.vue";
import EventFieldValues from "./EventFieldValues.vue";
import Feedback from "./Feedback.vue";

type EventData = z.infer<typeof dto.eventData>;
type Entry = z.infer<typeof dto.eventEntry>;
const props = defineProps<{ eventId: string }>();
const session = useSession();
const params = { path: { id: props.eventId } };
const { run, busy, error, notice } = useTask();
const data = ref<EventData>();
const selection = ref("");
const entries = ref<Entry[]>([]);
const page = ref(1);
const hasMore = ref(false);
const archived = ref(false);
const title = ref("");
const values = ref<FieldValues>({});
const clearHidden = ref<string[]>([]);
const focused = ref<Entry>();
const mode = ref<"event" | "entry" | "detail">();
const open = computed({
  get: () => !!mode.value,
  set: (shown) => {
    if (!shown) mode.value = undefined;
  },
});
const type = computed(() => data.value?.type);
const editable = computed(
  () => !!data.value?.canEdit && !session.actor?.simulation,
);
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
  data.value = await result(
    api.GET("/api/events/{id}/custom-data", { params }),
  );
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
void reload();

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
  }, "common.saved");
}

function editEventValues() {
  error.value = "";
  values.value = { ...data.value?.values };
  clearHidden.value = [];
  mode.value = "event";
}

function saveEventValues() {
  const current = data.value;
  const structure = current?.type;
  if (!current || !structure) return;
  return run(async () => {
    data.value = await result(
      api.PATCH("/api/events/{id}/custom-data", {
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
  }, "common.saved");
}

function entryParams(entryId: string) {
  return { path: { ...params.path, entryId } };
}

function openEntry(entryId: string) {
  return run(async () => {
    const [current, entry] = await Promise.all([
      result(api.GET("/api/events/{id}/custom-data", { params })),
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

function editEntry(entry?: Entry) {
  error.value = "";
  focused.value = entry;
  title.value = entry?.title ?? "";
  values.value = { ...entry?.values };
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
  }, "common.saved");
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
  }, "common.saved");
}

function changePage(next: number) {
  page.value = next;
  return reload();
}
</script>

<template>
  <Feedback v-if="!mode" :error="error" :busy="busy" :notice="notice" />
  <div v-if="error && !mode" class="actions">
    <q-btn flat no-caps label="Aktualisieren" :disable="busy" @click="reload" />
  </div>
  <section v-if="data" class="panel stack" aria-labelledby="event-custom-data">
    <div class="toolbar">
      <h2 id="event-custom-data">Zusatzinfos</h2>
      <q-btn
        v-if="editable && eventFields.some((field) => !field.archived)"
        flat
        no-caps
        color="primary"
        label="Zusatzinfos bearbeiten"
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
        >Veranstaltungstyp
        <select v-model="selection" :disabled="busy">
          <option value="">Ohne Veranstaltungstyp</option>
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
        label="Typ übernehmen"
        :disable="busy || selection === (type?.id ?? '')"
      />
    </form>
    <p v-else-if="type" class="muted">Veranstaltungstyp · {{ type.name }}</p>
    <div v-else class="stack">
      <p class="muted">Dieser Veranstaltung ist noch kein Typ zugeordnet.</p>
      <RouterLink
        v-if="editable && session.can('settings.manage')"
        to="/verwaltung/veranstaltungstypen"
        >Veranstaltungstyp anlegen</RouterLink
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
      Noch keine Zusatzinfos erfasst.
    </p>
  </section>
  <section
    v-if="type?.entriesEnabled"
    class="panel stack"
    aria-labelledby="event-data-entries"
  >
    <div class="toolbar">
      <h2 id="event-data-entries">{{ type.entryLabel }}</h2>
      <div v-if="editable" class="actions">
        <label class="check">
          <input
            v-model="archived"
            type="checkbox"
            :disabled="busy"
            @change="changePage(1)"
          />
          Archiv anzeigen
        </label>
        <q-btn
          unelevated
          no-caps
          color="primary"
          label="Eintrag hinzufügen"
          :disable="busy"
          @click="editEntry()"
        />
      </div>
    </div>
    <div v-if="entries.length" class="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Name / Titel</th>
            <th v-for="column in columns" :key="column.id" scope="col">
              {{ column.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in entries" :key="entry.id">
            <th scope="row">
              <button
                type="button"
                class="entry-link"
                :disabled="busy"
                @click="openEntry(entry.id)"
              >
                {{ entry.title }}
              </button>
            </th>
            <td v-for="column in columns" :key="column.id">
              {{ displayValue(column.kind, entry.values[column.id]) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="!busy" class="muted">
      {{
        archived
          ? "Keine archivierten Einträge."
          : "Noch keine Einträge erfasst."
      }}
    </p>
    <div v-if="page > 1 || hasMore" class="actions">
      <q-btn
        flat
        no-caps
        label="Vorherige Seite"
        :disable="busy || page === 1"
        @click="changePage(page - 1)"
      />
      <span class="small" aria-live="polite">Seite {{ page }}</span>
      <q-btn
        flat
        no-caps
        label="Nächste Seite"
        :disable="busy || !hasMore"
        @click="changePage(page + 1)"
      />
    </div>
  </section>

  <q-dialog v-model="open" :persistent="busy">
    <q-card v-if="type" class="dialog-panel stack">
      <Feedback :error="error" :busy="busy" :notice="notice" />
      <form
        v-if="mode === 'event'"
        class="stack"
        @submit.prevent="saveEventValues"
      >
        <h2>Zusatzinfos bearbeiten</h2>
        <EventFieldInputs v-model="values" :fields="type.eventFields" />
        <label
          v-for="field in type.eventFields.filter(
            (item) => item.archived && Object.hasOwn(values, item.id),
          )"
          :key="field.id"
          class="check"
        >
          <input v-model="clearHidden" type="checkbox" :value="field.id" />
          Gespeicherten Wert für „{{ field.label }}“ löschen
        </label>
        <div class="actions">
          <q-btn
            flat
            no-caps
            :label="$t('common.cancel')"
            :disable="busy"
            @click="open = false"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            type="submit"
            :label="$t('common.save')"
            :disable="busy"
          />
        </div>
      </form>
      <form
        v-else-if="mode === 'entry'"
        class="stack"
        @submit.prevent="saveEntry"
      >
        <h2>{{ focused ? "Eintrag bearbeiten" : "Eintrag hinzufügen" }}</h2>
        <label class="field"
          >Name / Titel <input v-model="title" required maxlength="150"
        /></label>
        <EventFieldInputs v-model="values" :fields="type.entryFields" />
        <label
          v-for="field in type.entryFields.filter(
            (item) => item.archived && Object.hasOwn(values, item.id),
          )"
          :key="field.id"
          class="check"
        >
          <input v-model="clearHidden" type="checkbox" :value="field.id" />
          Gespeicherten Wert für „{{ field.label }}“ löschen
        </label>
        <div class="actions">
          <q-btn
            flat
            no-caps
            :label="$t('common.cancel')"
            :disable="busy"
            @click="mode = focused ? 'detail' : undefined"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            type="submit"
            :label="$t('common.save')"
            :disable="busy"
          />
        </div>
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
            label="Eintrag bearbeiten"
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
  </q-dialog>
</template>

<style scoped>
.type-form {
  align-items: flex-end;
}
.type-form label {
  width: min(100%, 23rem);
}
.entry-link {
  background: none;
  border: 0;
  padding: 0;
  color: var(--q-primary);
  text-decoration: underline;
  cursor: pointer;
  text-align: left;
}
td {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  min-width: 8rem;
  max-width: 22rem;
}
</style>

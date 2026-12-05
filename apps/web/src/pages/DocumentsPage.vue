<script setup lang="ts">
import { computed, ref } from "vue";
import { documentPermissions, dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { berlinDay, noon } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";
import DocumentLinks from "../components/DocumentLinks.vue";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";

type Series = z.infer<typeof dto.documentSeries>;
type Document = z.infer<typeof dto.documentItem>;
const session = useSession();
const permitted = computed(() =>
  documentPermissions.some((permission) => session.can(permission)),
);
const writable = computed(() => permitted.value && !session.actor?.simulation);
const { run, error, busy, notice } = useTask();
const series = ref<Series[]>([]);
const documents = ref<Document[]>([]);
const selection = ref("");
const selected = computed(() =>
  series.value.find((entry) => entry.id === selection.value),
);
const latest = computed(() =>
  documents.value.find((entry) => entry.publishedAt),
);
const latestBase = computed(() =>
  selected.value
    ? `/api/public/document-series/${selected.value.slug}/latest`
    : "",
);
const seriesForm = ref<{ id?: string; name: string; slug: string }>();
const showSeries = ref(false);
const showDocument = ref(false);
const documentForm = ref({ title: "", issueDate: "" });
const editing = ref<Document>();
const pdf = ref<File>();
const cover = ref<File>();
const publication = ref<Document>();
const showPublication = ref(false);
const dialogOpen = computed(
  () => showSeries.value || showDocument.value || showPublication.value,
);
const copyValue = ref("");
const dateFormat = new Intl.DateTimeFormat("de-DE", {
  dateStyle: "medium",
  timeZone: "Europe/Berlin",
});

async function loadDocuments() {
  const seriesId = selection.value || undefined;
  documents.value = await result(
    api.GET("/api/documents", { params: { query: { seriesId } } }),
  );
}

if (permitted.value)
  void run(async () => {
    series.value = await result(api.GET("/api/document-series"));
    await loadDocuments();
  });

function chooseSeries(event: Event) {
  selection.value = (event.target as HTMLSelectElement).value;
  documents.value = [];
  copyValue.value = "";
  void run(loadDocuments);
}

function startSeries(entry?: Series) {
  error.value = "";
  seriesForm.value = entry ? { ...entry } : { name: "", slug: "" };
  showSeries.value = true;
}

function saveSeries() {
  const input = seriesForm.value;
  if (!input) return;
  return run(async () => {
    const saved = input.id
      ? await result(
          api.PATCH("/api/document-series/{id}", {
            params: { path: { id: input.id } },
            body: { name: input.name },
          }),
        )
      : await result(
          api.POST("/api/document-series", {
            body: { name: input.name, slug: input.slug },
          }),
        );
    series.value = [
      ...series.value.filter((entry) => entry.id !== saved.id),
      saved,
    ].sort((a, b) => a.name.localeCompare(b.name, "de"));
    selection.value = saved.id;
    showSeries.value = false;
    await loadDocuments();
  }, "common.saved");
}

function startDocument(entry?: Document) {
  error.value = "";
  editing.value = entry;
  documentForm.value = {
    title: entry?.title ?? "",
    issueDate: entry?.issueDate ?? berlinDay(),
  };
  pdf.value = undefined;
  cover.value = undefined;
  showDocument.value = true;
}

const fileFrom = (event: Event) =>
  (event.target as HTMLInputElement).files?.[0];

function saveDocument() {
  const id = editing.value?.id;
  const seriesId = selection.value || undefined;
  const fields = {
    ...documentForm.value,
    pdf: pdf.value?.name,
    cover: cover.value?.name,
  };
  return run(async () => {
    const file = pdf.value;
    if (file && file.size > dto.documentPdfLimit)
      throw new Error("Das PDF darf höchstens 15 MiB groß sein.");
    if (cover.value && cover.value.size > dto.documentCoverLimit)
      throw new Error("Das Titelbild darf höchstens 3 MiB groß sein.");
    const form = new FormData();
    form.append("title", fields.title);
    form.append("issueDate", fields.issueDate);
    if (!id && seriesId) form.append("seriesId", seriesId);
    if (file) form.append("pdf", file);
    if (cover.value) form.append("cover", cover.value);
    const bodySerializer = () => form;
    if (id)
      await result(
        api.PATCH("/api/documents/{id}", {
          params: { path: { id } },
          body: fields,
          bodySerializer,
        }),
      );
    else {
      if (!file) throw new Error("Bitte wähle eine PDF-Datei aus.");
      await result(
        api.POST("/api/documents", {
          body: { ...fields, seriesId, pdf: file.name },
          bodySerializer,
        }),
      );
    }
    pdf.value = undefined;
    cover.value = undefined;
    showDocument.value = false;
    await loadDocuments();
  }, "common.saved");
}

function confirmPublication(entry: Document) {
  error.value = "";
  publication.value = entry;
  showPublication.value = true;
}

function changePublication() {
  const entry = publication.value;
  if (!entry) return;
  return run(async () => {
    await result(
      api.PATCH("/api/documents/{id}/publication", {
        params: { path: { id: entry.id } },
        body: { published: !entry.publishedAt },
      }),
    );
    showPublication.value = false;
    await loadDocuments();
  }, "common.saved");
}

async function copy(path: string) {
  const link = new URL(path, window.location.origin).href;
  try {
    await navigator.clipboard.writeText(link);
    copyValue.value = "";
    notice.value = "Link kopiert.";
  } catch {
    copyValue.value = link;
  }
}

function documentBase(entry: Document) {
  return entry.publishedAt
    ? `/api/public/documents/${entry.id}`
    : `/api/documents/${entry.id}/files`;
}
</script>

<template>
  <PageHeading title="Dokumente">
    <template v-if="writable" #default>
      <q-btn
        outline
        no-caps
        color="primary"
        label="Serie anlegen"
        :disable="busy"
        @click="startSeries()"
      />
      <q-btn
        unelevated
        no-caps
        color="primary"
        label="Dokument hochladen"
        :disable="busy"
        @click="startDocument()"
      />
    </template>
  </PageHeading>
  <p v-if="!permitted" class="error" role="alert">
    Für die Dokumentenverwaltung fehlt die Berechtigung.
  </p>
  <div v-else class="stack">
    <Feedback v-if="!dialogOpen" :error="error" :busy="busy" :notice="notice" />
    <label v-if="copyValue" class="field"
      >Link zum Kopieren
      <input
        :value="copyValue"
        readonly
        @focus="($event.target as HTMLInputElement).select()"
      />
    </label>
    <label class="field series-select"
      >Sammlung
      <select :value="selection" :disabled="busy" @change="chooseSeries">
        <option value="">Einzeldokumente</option>
        <option v-for="entry in series" :key="entry.id" :value="entry.id">
          {{ entry.name }}
        </option>
      </select>
    </label>
    <section
      v-if="selected"
      aria-labelledby="latest-document"
      class="panel latest-panel"
    >
      <div class="stack">
        <div class="actions">
          <h2 id="latest-document">Aktuelle Ausgabe</h2>
          <q-btn
            v-if="writable"
            flat
            dense
            no-caps
            color="primary"
            label="Serie umbenennen"
            :disable="busy"
            @click="startSeries(selected)"
          />
        </div>
        <div v-if="latest">
          <strong>{{ latest.title }}</strong>
          <span class="issue-date">{{
            dateFormat.format(noon(latest.issueDate))
          }}</span>
        </div>
        <p v-else class="muted">
          Diese Serie hat noch keine veröffentlichte Ausgabe.
        </p>
        <p>Diese Links bleiben bei jeder neuen Ausgabe gleich.</p>
        <DocumentLinks
          :base="latestBase"
          :cover="!!latest?.hasCover"
          share
          @copy="copy"
        />
      </div>
      <img
        v-if="latest?.hasCover"
        :key="latest.id"
        :src="
          '/api/public/documents/' +
          latest.id +
          '/titelbild?v=' +
          encodeURIComponent(latest.publishedAt ?? '')
        "
        :alt="'Titelbild – ' + latest.title"
      />
    </section>
    <section
      v-if="documents.length"
      class="stack"
      aria-labelledby="document-list"
    >
      <h2 id="document-list">
        {{ selected ? "Ausgaben" : "Einzeldokumente" }}
      </h2>
      <article v-for="entry in documents" :key="entry.id" class="panel stack">
        <div class="document-row">
          <div>
            <h3>{{ entry.title }}</h3>
            <span class="muted">{{
              dateFormat.format(noon(entry.issueDate))
            }}</span>
          </div>
          <span class="pill" :class="{ REQUESTED: !entry.publishedAt }">{{
            entry.publishedAt ? "Veröffentlicht" : "Entwurf"
          }}</span>
        </div>
        <div class="document-row">
          <DocumentLinks
            v-if="entry.publishedAt || writable"
            :base="documentBase(entry)"
            :cover="entry.hasCover"
            :share="!!entry.publishedAt"
            @copy="copy"
          />
          <div v-if="writable" class="actions">
            <q-btn
              v-if="!entry.publishedAt"
              flat
              no-caps
              color="primary"
              label="Bearbeiten"
              :disable="busy"
              @click="startDocument(entry)"
            />
            <q-btn
              outline
              no-caps
              color="primary"
              :label="entry.publishedAt ? 'Zurückziehen' : 'Veröffentlichen'"
              :disable="busy"
              @click="confirmPublication(entry)"
            />
          </div>
        </div>
      </article>
    </section>
    <p v-else-if="!busy" class="muted">
      {{
        selected
          ? "Noch keine Ausgaben angelegt."
          : "Noch keine Einzeldokumente angelegt."
      }}
    </p>
  </div>

  <q-dialog v-model="showSeries" :persistent="busy">
    <q-card v-if="seriesForm" class="panel dialog-panel">
      <form class="stack" @submit.prevent="saveSeries">
        <h2>{{ seriesForm.id ? "Serie umbenennen" : "Serie anlegen" }}</h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >Serienname <input v-model="seriesForm.name" required maxlength="150"
        /></label>
        <label v-if="!seriesForm.id" class="field"
          >Link-Kennung
          <input
            v-model="seriesForm.slug"
            required
            maxlength="80"
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            placeholder="kircheninformation"
            aria-describedby="slug-hint"
          />
          <small id="slug-hint"
            >Kleinbuchstaben, Zahlen und Bindestriche. Die Kennung bleibt nach
            dem Anlegen fest.</small
          >
        </label>
        <div class="actions">
          <q-btn
            flat
            no-caps
            label="Abbrechen"
            :disable="busy"
            @click="showSeries = false"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            type="submit"
            label="Speichern"
            :disable="busy"
          />
        </div>
      </form>
    </q-card>
  </q-dialog>

  <q-dialog v-model="showDocument" :persistent="busy">
    <q-card class="panel dialog-panel">
      <form class="stack" @submit.prevent="saveDocument">
        <h2>{{ editing ? "Entwurf bearbeiten" : "Dokument hochladen" }}</h2>
        <p class="muted">{{ selected?.name ?? "Einzeldokument" }}</p>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >Titel <input v-model="documentForm.title" required maxlength="150"
        /></label>
        <label class="field"
          >Ausgabedatum
          <input v-model="documentForm.issueDate" required type="date"
        /></label>
        <label class="field"
          >PDF (max. 15 MiB)
          <input
            type="file"
            accept="application/pdf,.pdf"
            :required="!editing"
            @change="pdf = fileFrom($event)"
          />
        </label>
        <label class="field"
          >Titelbild (JPG oder PNG, max. 3 MiB)
          <input
            type="file"
            accept="image/jpeg,image/png,.jpg,.jpeg,.png"
            :required="!!selected && !editing"
            @change="cover = fileFrom($event)"
          />
        </label>
        <p v-if="editing" class="muted">
          Ohne neue Datei bleibt die bisherige Datei erhalten.
        </p>
        <div class="actions">
          <q-btn
            flat
            no-caps
            label="Abbrechen"
            :disable="busy"
            @click="showDocument = false"
          />
          <q-btn
            unelevated
            no-caps
            color="primary"
            type="submit"
            label="Entwurf speichern"
            :disable="busy"
          />
        </div>
      </form>
    </q-card>
  </q-dialog>

  <q-dialog v-model="showPublication" :persistent="busy">
    <q-card v-if="publication" class="panel dialog-panel stack">
      <h2>
        {{
          publication.publishedAt
            ? "Veröffentlichung zurückziehen?"
            : "Dokument veröffentlichen?"
        }}
      </h2>
      <p v-if="publication.publishedAt">
        Die öffentlichen Links dieser Ausgabe werden deaktiviert.
      </p>
      <p v-else>
        Mit den öffentlichen Links können alle auf die Dateien von „{{
          publication.title
        }}“ zugreifen.
      </p>
      <Feedback :error="error" :busy="busy" />
      <div class="actions">
        <q-btn
          flat
          no-caps
          label="Abbrechen"
          :disable="busy"
          @click="showPublication = false"
        />
        <q-btn
          unelevated
          no-caps
          color="primary"
          :label="publication.publishedAt ? 'Zurückziehen' : 'Veröffentlichen'"
          :disable="busy"
          @click="changePublication"
        />
      </div>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.series-select {
  width: min(100%, 26rem);
}
.latest-panel,
.document-row {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 1rem;
  flex-wrap: wrap;
}
.latest-panel img {
  max-width: min(100%, 8rem);
  max-height: 11rem;
  object-fit: contain;
  border: 1px solid var(--border);
  border-radius: 0.3rem;
}
.latest-panel h2,
.latest-panel p,
.document-row h3 {
  margin: 0;
}
.issue-date {
  margin-left: 0.6rem;
}
</style>

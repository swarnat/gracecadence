<script setup lang="ts">
import { computed, ref } from "vue";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import AgendaPresetEditor from "../components/AgendaPresetEditor.vue";
import EventFieldEditor from "../components/EventFieldEditor.vue";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import type { EventField, FieldDraft } from "../event-fields";
import { useSession } from "../session";
import { useTask } from "../task";

type EventType = z.infer<typeof dto.eventType>;
type TemplatePoint = EventType["agendaTemplate"][number] & { key: string };
const agendaPoints = ref<TemplatePoint[]>([]);
const agendaBlocks = ref<TemplatePoint[]>([]);
const agendaTeams = ref<
  { id: string; name: string; campus: { name: string } | null }[]
>([]);
function presetDraft(points: EventType["agendaTemplate"] = []) {
  return points.map((point) => ({ ...point, key: crypto.randomUUID() }));
}
function presetInput({ title, duration, teamId, notes }: TemplatePoint) {
  return { title, duration, teamId, notes };
}
const session = useSession();
const permitted = computed(() => session.can("settings.manage"));
const { run, busy, error, notice } = useTask();
const types = ref<EventType[]>([]);
const selected = ref<EventType>();
const name = ref("");
const entriesEnabled = ref(false);
const entryLabel = ref("Einträge");
const eventFields = ref<FieldDraft[]>([]);
const entryFields = ref<FieldDraft[]>([]);
const savedIds = computed(() =>
  [
    ...(selected.value?.eventFields ?? []),
    ...(selected.value?.entryFields ?? []),
  ].map(({ id }) => id),
);
const writable = computed(
  () => permitted.value && !session.actor?.simulation && !busy.value,
);

function draft({ options, ...field }: EventField): FieldDraft {
  return { ...field, optionText: options.join("\n") };
}

function select(type?: EventType) {
  selected.value = type;
  name.value = type?.name ?? "";
  entriesEnabled.value = type?.entriesEnabled ?? false;
  entryLabel.value = type?.entryLabel ?? "Einträge";
  agendaPoints.value = presetDraft(type?.agendaTemplate);
  agendaBlocks.value = presetDraft(type?.agendaBlocks);
  eventFields.value = type?.eventFields.map(draft) ?? [];
  entryFields.value = type?.entryFields.map(draft) ?? [];
}

function choose(event: Event) {
  const id = (event.target as HTMLSelectElement).value;
  select(types.value.find((item) => item.id === id));
}

function definition({ optionText, ...field }: FieldDraft): EventField {
  return {
    ...field,
    options:
      field.kind === "CHOICE"
        ? optionText
            .split(/\r?\n/)
            .map((option) => option.trim())
            .filter(Boolean)
        : [],
  };
}

function refresh() {
  return run(async () => {
    const id = selected.value?.id;
    const [availableTypes, teams] = await Promise.all([
      result(api.GET("/api/event-types")),
      result(api.GET("/api/event-types/agenda-teams")),
    ]);
    types.value = availableTypes;
    agendaTeams.value = teams;
    select(
      types.value.find((item) => item.id === id) ??
        (session.actor?.simulation ? types.value[0] : undefined),
    );
  });
}

if (permitted.value) void refresh();

function save() {
  return run(async () => {
    const body = {
      name: name.value,
      agendaTemplate: agendaPoints.value.map(presetInput),
      agendaBlocks: agendaBlocks.value.map(presetInput),
      entriesEnabled: entriesEnabled.value,
      eventFields: eventFields.value.map(definition),
      ...(entriesEnabled.value
        ? {
            entryLabel: entryLabel.value,
            entryFields: entryFields.value.map(definition),
          }
        : {}),
    };
    const type = selected.value;
    const saved = type
      ? await result(
          api.PATCH("/api/event-types/{id}", {
            params: { path: { id: type.id } },
            body: { ...body, revision: type.revision },
          }),
        )
      : await result(api.POST("/api/event-types", { body }));
    types.value = [
      ...types.value.filter((item) => item.id !== saved.id),
      saved,
    ].sort((a, b) => a.name.localeCompare(b.name, "de"));
    select(saved);
  }, "common.saved");
}
</script>

<template>
  <RouterLink to="/verwaltung" class="small">{{ $t("nav.admin") }}</RouterLink>
  <PageHeading
    title="Veranstaltungstypen"
    summary="Lege Zusatzinfos, Einträge, Ablaufplan-Vorlage und Standardbausteine für einen Veranstaltungstyp fest."
  />
  <p v-if="!permitted" class="error" role="alert">
    Für die Verwaltung der Veranstaltungstypen fehlt die Berechtigung.
  </p>
  <div v-else class="stack">
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <div class="actions type-selection">
      <label class="field"
        >Veranstaltungstyp
        <select :value="selected?.id ?? ''" :disabled="busy" @change="choose">
          <option v-if="!session.actor?.simulation" value="">
            Neuer Veranstaltungstyp
          </option>
          <option v-for="type in types" :key="type.id" :value="type.id">
            {{ type.name }}
          </option>
        </select>
      </label>
      <q-btn
        v-if="error"
        flat
        no-caps
        label="Aktualisieren"
        :disable="busy"
        @click="refresh"
      />
    </div>
    <form
      v-if="!session.actor?.simulation || selected"
      class="stack"
      @submit.prevent="save"
    >
      <section class="panel fields" aria-label="Bezeichnungen">
        <label class="field"
          >Typname
          <input v-model="name" required maxlength="150" :disabled="!writable"
        /></label>
        <label class="check">
          <input
            v-model="entriesEnabled"
            type="checkbox"
            :disabled="!writable"
          />
          Eintragsliste verwenden
        </label>
        <label v-if="entriesEnabled" class="field"
          >Bezeichnung für die Eintragsliste
          <input
            v-model="entryLabel"
            required
            maxlength="150"
            :disabled="!writable"
        /></label>
      </section>
      <EventFieldEditor
        v-model="eventFields"
        title="Zusatzinfos der Veranstaltung"
        :editable="writable"
        :saved-fields="savedIds"
      />
      <EventFieldEditor
        v-if="entriesEnabled"
        v-model="entryFields"
        title="Felder pro Eintrag"
        :editable="writable"
        :saved-fields="savedIds"
      />
      <AgendaPresetEditor
        v-model="agendaPoints"
        title="Ablaufplan-Vorlage"
        add-label="Vorlagenpunkt hinzufügen"
        :teams="agendaTeams"
        :editable="!session.actor?.simulation"
        :writable="writable"
        ordered
      />
      <AgendaPresetEditor
        v-model="agendaBlocks"
        title="Standardbausteine"
        add-label="Standardbaustein hinzufügen"
        :teams="agendaTeams"
        :editable="!session.actor?.simulation"
        :writable="writable"
      />
      <div v-if="!session.actor?.simulation">
        <q-btn
          unelevated
          no-caps
          color="primary"
          type="submit"
          label="Typ speichern"
          :disable="!writable"
        />
      </div>
    </form>
  </div>
</template>

<style scoped>
.type-selection {
  align-items: flex-end;
}
.type-selection label {
  width: min(100%, 25rem);
}
</style>

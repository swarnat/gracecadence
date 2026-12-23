<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import AgendaPresetEditor from "../components/AgendaPresetEditor.vue";
import EventFieldEditor from "../components/EventFieldEditor.vue";
import Feedback from "../components/Feedback.vue";
import FormActions from "../components/FormActions.vue";
import PageHeading from "../components/PageHeading.vue";
import type { FieldDraft } from "../event-fields";
import { useSession } from "../session";
import { useTask } from "../task";
import type { EventField, EventType } from "../types";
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
const { t } = useI18n();
const session = useSession();
const permitted = computed(() => session.can("settings.manage"));
const { run, busy, error, notice } = useTask();
const types = ref<EventType[]>([]);
const selected = ref<EventType>();
const name = ref("");
const entriesEnabled = ref(false);
const entryLabel = ref(t("admin.eventType.entries"));
const eventFields = ref<FieldDraft[]>([]);
const entryFields = ref<FieldDraft[]>([]);
const savedIds = computed(() =>
  [
    ...(selected.value?.eventFields ?? []),
    ...(selected.value?.entryFields ?? []),
  ].map(({ id }) => id),
);
const writable = computed(
  () => permitted.value && !session.readOnly && !busy.value,
);

function draft({ options, ...field }: EventField): FieldDraft {
  return { ...field, optionText: options.join("\n") };
}

function select(type?: EventType) {
  selected.value = type;
  name.value = type?.name ?? "";
  entriesEnabled.value = type?.entriesEnabled ?? false;
  entryLabel.value = type?.entryLabel ?? t("admin.eventType.entries");
  agendaPoints.value = presetDraft(type?.agendaTemplate);
  agendaBlocks.value = presetDraft(type?.agendaBlocks);
  eventFields.value = type?.eventFields.map(draft) ?? [];
  entryFields.value = type?.entryFields.map(draft) ?? [];
}

const selectedId = computed({
  get: () => selected.value?.id ?? "",
  set: (id) => {
    select(types.value.find((item) => item.id === id));
  },
});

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
      session.modules?.agenda
        ? result(api.GET("/api/event-types/agenda-teams"))
        : [],
    ]);
    types.value = availableTypes;
    agendaTeams.value = teams;
    select(
      types.value.find((item) => item.id === id) ??
        (session.readOnly ? types.value[0] : undefined),
    );
  });
}

if (permitted.value) void refresh();

function save() {
  return run(async () => {
    const body = {
      name: name.value,
      ...(session.modules?.agenda
        ? {
            agendaTemplate: agendaPoints.value.map(presetInput),
            agendaBlocks: agendaBlocks.value.map(presetInput),
          }
        : {}),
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
    :title="$t('admin.eventTypes')"
    :summary="$t('admin.eventType.summary')"
  />
  <p v-if="!permitted" class="error" role="alert">
    {{ $t("admin.eventType.forbidden") }}
  </p>
  <div v-else class="stack">
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <div class="actions type-selection">
      <label class="field"
        >{{ $t("admin.eventType.type") }}
        <select v-model="selectedId" :disabled="busy">
          <option v-if="!session.readOnly" value="">
            {{ $t("admin.eventType.new") }}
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
        :label="$t('common.refresh')"
        :disable="busy"
        @click="refresh"
      />
    </div>
    <form
      v-if="!session.readOnly || selected"
      class="stack"
      @submit.prevent="save"
    >
      <section class="panel fields" :aria-label="$t('admin.eventType.names')">
        <label class="field"
          >{{ $t("admin.eventType.name") }}
          <input v-model="name" required maxlength="150" :disabled="!writable"
        /></label>
        <label class="check">
          <input
            v-model="entriesEnabled"
            type="checkbox"
            :disabled="!writable"
          />
          {{ $t("admin.eventType.useEntries") }}
        </label>
        <label v-if="entriesEnabled" class="field"
          >{{ $t("admin.eventType.entryLabel") }}
          <input
            v-model="entryLabel"
            required
            maxlength="150"
            :disabled="!writable"
        /></label>
      </section>
      <EventFieldEditor
        v-model="eventFields"
        :title="$t('admin.eventType.eventFields')"
        :editable="writable"
        :saved-fields="savedIds"
      />
      <EventFieldEditor
        v-if="entriesEnabled"
        v-model="entryFields"
        :title="$t('admin.eventType.entryFields')"
        :editable="writable"
        :saved-fields="savedIds"
      />
      <AgendaPresetEditor
        v-if="session.modules?.agenda"
        v-model="agendaPoints"
        :title="$t('admin.eventType.agendaTemplate')"
        :add-label="$t('admin.eventType.addTemplatePoint')"
        :teams="agendaTeams"
        :editable="!session.readOnly"
        :writable="writable"
        ordered
      />
      <AgendaPresetEditor
        v-if="session.modules?.agenda"
        v-model="agendaBlocks"
        :title="$t('admin.eventType.blocks')"
        :add-label="$t('admin.eventType.addBlock')"
        :teams="agendaTeams"
        :editable="!session.readOnly"
        :writable="writable"
      />
      <FormActions
        v-if="!session.readOnly"
        :label="$t('admin.eventType.save')"
        :disabled="!writable"
      />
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

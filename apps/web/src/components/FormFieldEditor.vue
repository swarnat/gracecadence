<script setup lang="ts" generic="Draft extends FieldDraft">
import { useI18n } from "vue-i18n";
import { draftOptions, fieldKinds, type FieldDraft } from "../event-fields";
import EventFieldInputs from "./EventFieldInputs.vue";
import IconButton from "./IconButton.vue";

const props = defineProps<{
  title: string;
  editable: boolean;
  savedFields: string[];
  /** Creates the draft that "add" appends. */
  blank: () => Draft;
  /** Whether a field can have a default value; by default each one can. */
  hasDefault?: (field: Draft) => boolean;
}>();
const emit = defineEmits<{ kindChanged: [field: Draft] }>();
defineSlots<{
  /** Settings that only this kind of form has. */
  flags(slot: { field: Draft }): unknown;
}>();
const fields = defineModel<Draft[]>({ required: true });

const { t } = useI18n();
/** The field itself, asked for its default value. */
const defaultField = ({ id, kind, optionText }: FieldDraft) => ({
  id,
  kind,
  label: t("events.fields.defaultValue"),
  required: false,
  archived: false,
  options: draftOptions({ kind, optionText }),
});

function addField() {
  fields.value = [...fields.value, props.blank()];
}

function changeKind(field: Draft) {
  field.defaults = {};
  emit("kindChanged", field);
}

function toggleArchived(field: FieldDraft) {
  field.archived = !field.archived;
}

function move(index: number, direction: number) {
  const updated = [...fields.value];
  const selected = updated[index];
  const neighbor = updated[index + direction];
  if (!selected || !neighbor) return;
  updated[index] = neighbor;
  updated[index + direction] = selected;
  fields.value = updated;
}
</script>

<template>
  <fieldset class="panel stack field-editor">
    <legend>{{ title }}</legend>
    <p v-if="!fields.length" class="muted">{{ $t("events.fields.empty") }}</p>
    <div
      v-for="(field, index) in fields"
      :key="field.id"
      class="field-definition stack"
    >
      <div class="field-row">
        <label class="field field-name"
          >{{ $t("events.fields.label") }}
          <input
            v-model="field.label"
            required
            maxlength="150"
            :disabled="!editable || field.archived"
          />
        </label>
        <label class="field"
          >{{ $t("events.fields.kind") }}
          <select
            v-model="field.kind"
            :disabled="!editable || savedFields.includes(field.id)"
            @change="changeKind(field)"
          >
            <option v-for="kind in fieldKinds" :key="kind" :value="kind">
              {{ $t("events.kinds." + kind) }}
            </option>
          </select>
        </label>
        <template v-if="!field.archived">
          <label class="check"
            ><input
              v-model="field.required"
              type="checkbox"
              :disabled="!editable"
            />
            {{ $t("events.fields.required") }}</label
          >
          <slot name="flags" :field="field" />
        </template>
      </div>
      <div class="field-row">
        <p v-if="field.archived" class="muted field-name">
          {{ $t("events.fields.hiddenHint") }}
        </p>
        <template v-else>
          <label v-if="field.kind === 'CHOICE'" class="field field-name"
            >{{ $t("events.fields.options") }}
            <textarea
              v-model="field.optionText"
              required
              rows="3"
              maxlength="3029"
              :disabled="!editable"
            ></textarea>
          </label>
          <fieldset
            v-if="hasDefault?.(field) ?? true"
            class="default-value"
            :disabled="!editable"
          >
            <EventFieldInputs
              v-model="field.defaults"
              :fields="[defaultField(field)]"
            />
          </fieldset>
        </template>
        <div v-if="editable" class="field-tools">
          <IconButton
            icon="up"
            :label="$t('events.fields.up')"
            :disabled="index === 0"
            @click="move(index, -1)"
          />
          <IconButton
            icon="down"
            :label="$t('events.fields.down')"
            :disabled="index === fields.length - 1"
            @click="move(index, 1)"
          />
          <IconButton
            v-if="savedFields.includes(field.id)"
            :icon="field.archived ? 'hidden' : 'visible'"
            :label="
              $t(field.archived ? 'events.fields.show' : 'events.fields.hide')
            "
            @click="toggleArchived(field)"
          />
          <IconButton
            v-else
            icon="remove"
            :label="$t('common.remove')"
            @click="fields = fields.filter((entry) => entry.id !== field.id)"
          />
        </div>
      </div>
    </div>
    <div v-if="editable">
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('events.fields.add')"
        :disable="fields.filter((field) => !field.archived).length >= 30"
        @click="addField"
      />
    </div>
  </fieldset>
</template>

<style scoped>
.field-editor {
  margin: 0;
  margin-top: var(--space-2);
}
.field-editor legend {
  padding: 0 var(--space-1);
  font: var(--type-title-3);
  font-weight: 700;
}
.field-definition {
  border-bottom: 1px solid var(--line);
  padding-bottom: var(--space-3);
}
.field-row {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--space-3) var(--space-4);
}
.field-row > .field,
.default-value {
  flex: 1 1 160px;
  min-width: 0;
}
.field-row > .field-name {
  flex: 2 1 220px;
}

/* In line with the inputs, which have their label above. */
.field-row > .check,
.field-row > :slotted(.check),
.field-tools {
  align-self: flex-end;
  min-height: 40px;
}
.default-value {
  margin: 0;
  padding: 0;
  border: 0;
}
.field-tools {
  display: flex;
  margin-left: auto;
}
</style>

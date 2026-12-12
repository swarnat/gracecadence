<script setup lang="ts">
import { fieldKinds, type FieldDraft } from "../event-fields";

defineProps<{ title: string; editable: boolean; savedFields: string[] }>();
const fields = defineModel<FieldDraft[]>({ required: true });

function addField() {
  fields.value = [
    ...fields.value,
    {
      id: crypto.randomUUID(),
      label: "",
      kind: "TEXT",
      required: false,
      inList: true,
      archived: false,
      optionText: "",
    },
  ];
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
      <div class="fields">
        <label class="field"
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
          >
            <option v-for="kind in fieldKinds" :key="kind" :value="kind">
              {{ $t("events.kinds." + kind) }}
            </option>
          </select>
        </label>
      </div>
      <label v-if="field.kind === 'CHOICE'" class="field"
        >{{ $t("events.fields.options") }}
        <textarea
          v-model="field.optionText"
          required
          rows="3"
          maxlength="3029"
          :disabled="!editable || field.archived"
        ></textarea>
      </label>
      <p v-if="field.archived" class="muted">
        {{ $t("events.fields.hiddenHint") }}
      </p>
      <div v-else class="actions field-flags">
        <label class="check"
          ><input
            v-model="field.required"
            type="checkbox"
            :disabled="!editable"
          />
          {{ $t("events.fields.required") }}</label
        >
        <label class="check"
          ><input
            v-model="field.inList"
            type="checkbox"
            :disabled="!editable"
          />
          {{ $t("events.fields.inList") }}</label
        >
      </div>
      <div v-if="editable" class="actions">
        <q-btn
          flat
          dense
          no-caps
          :label="$t('events.fields.up')"
          :disable="index === 0"
          @click="move(index, -1)"
        />
        <q-btn
          flat
          dense
          no-caps
          :label="$t('events.fields.down')"
          :disable="index === fields.length - 1"
          @click="move(index, 1)"
        />
        <q-btn
          v-if="savedFields.includes(field.id)"
          flat
          dense
          no-caps
          :label="
            $t(field.archived ? 'events.fields.show' : 'events.fields.hide')
          "
          @click="field.archived = !field.archived"
        />
        <q-btn
          v-else
          flat
          dense
          no-caps
          :label="$t('common.remove')"
          @click="fields = fields.filter((entry) => entry.id !== field.id)"
        />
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
.field-flags {
  gap: var(--space-5);
}
</style>

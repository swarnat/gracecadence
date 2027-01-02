<script setup lang="ts">
import { chosenOption } from "../dom";
import { blankField, type FieldDraft } from "../event-fields";
import type { EventField, FactKind } from "../types";
import FormFieldEditor from "./FormFieldEditor.vue";

const props = defineProps<{
  title: string;
  editable: boolean;
  savedFields: string[];
  /** Kinds of numbers that a field can count for; none for entries. */
  factKinds?: FactKind[];
}>();
const fields = defineModel<FieldDraft<EventField>[]>({ required: true });

const blank = (): FieldDraft<EventField> => ({ ...blankField(), inList: true });
const offered = (field: FieldDraft<EventField>) =>
  (props.factKinds ?? []).filter(
    ({ id, archivedAt }) => !archivedAt || id === field.fact?.kindId,
  );
/** A linked field asks for a number, so it never suggests one. */
function link(field: FieldDraft<EventField>, kindId: string) {
  const kind = props.factKinds?.find(({ id }) => id === kindId);
  field.fact = kind && { kindId, unit: kind.unit };
  if (kind) field.defaults = {};
}
</script>

<template>
  <FormFieldEditor
    v-model="fields"
    :title="title"
    :editable="editable"
    :saved-fields="savedFields"
    :blank="blank"
    :has-default="(field) => !field.fact"
    @kind-changed="(field) => link(field, '')"
  >
    <template #flags="{ field }">
      <label class="check"
        ><input v-model="field.inList" type="checkbox" :disabled="!editable" />
        {{ $t("events.fields.inList") }}</label
      >
      <label v-if="factKinds && field.kind === 'NUMBER'" class="field"
        >{{ $t("facts.field") }}
        <select
          :value="field.fact?.kindId ?? ''"
          :disabled="!editable"
          @change="link(field, chosenOption($event))"
        >
          <option value="">{{ $t("facts.noKind") }}</option>
          <option
            v-for="kind in offered(field)"
            :key="kind.id"
            :value="kind.id"
          >
            {{ kind.name }}
          </option>
        </select>
      </label>
    </template>
  </FormFieldEditor>
</template>

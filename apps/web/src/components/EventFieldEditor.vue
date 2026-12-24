<script setup lang="ts">
import { blankField, type FieldDraft } from "../event-fields";
import type { EventField } from "../types";
import FormFieldEditor from "./FormFieldEditor.vue";

defineProps<{ title: string; editable: boolean; savedFields: string[] }>();
const fields = defineModel<FieldDraft<EventField>[]>({ required: true });
</script>

<template>
  <FormFieldEditor
    v-model="fields"
    :title="title"
    :editable="editable"
    :saved-fields="savedFields"
    :blank="() => ({ ...blankField(), inList: true })"
  >
    <template #flags="{ field }">
      <label class="check"
        ><input v-model="field.inList" type="checkbox" :disabled="!editable" />
        {{ $t("events.fields.inList") }}</label
      >
    </template>
  </FormFieldEditor>
</template>

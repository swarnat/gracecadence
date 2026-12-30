<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { personChoices } from "../option-search";
import { useSession } from "../session";
import { useTask } from "../task";
import type { BookingNote, PersonLabel } from "../types";
import Feedback from "./Feedback.vue";
import SearchSelect from "./SearchSelect.vue";

/** What a booking by hand is for, and for whom. */
const note = defineModel<BookingNote>({ required: true });
/** Name of the person already chosen, who may be missing in the list. */
const props = defineProps<{ chosen?: string | null }>();
const session = useSession();
const { t } = useI18n();
const { run, error } = useTask();
const people = ref<PersonLabel[]>([]);
const { contactId } = note.value;
const choices = computed(() => {
  const listed = personChoices(people.value);
  const missing =
    contactId && !listed.some(({ id }) => id === contactId)
      ? [{ id: contactId, name: props.chosen ?? "" }]
      : [];
  return [{ id: null, name: t("resources.noContact") }, ...missing, ...listed];
});

onMounted(() => {
  if (session.has("person.read"))
    void run(async () => {
      people.value = await result(api.GET("/api/people/names"));
    });
});
</script>

<template>
  <label class="field"
    >{{ $t("resources.purpose")
    }}<input
      v-model.trim="note.purpose"
      maxlength="300"
      required
      aria-describedby="note-hint"
  /></label>
  <Feedback :error="error" />
  <SearchSelect
    v-if="people.length || contactId"
    v-model="note.contactId"
    :label="$t('resources.contact')"
    :choices="choices"
    aria-describedby="note-hint"
  />
  <p id="note-hint" class="muted">{{ $t("resources.noteHint") }}</p>
</template>

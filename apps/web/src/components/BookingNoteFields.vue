<script setup lang="ts">
import { onMounted, ref } from "vue";
import { api, result } from "../api";
import { useSession } from "../session";
import { useTask } from "../task";
import type { BookingNote, PersonLabel } from "../types";
import Feedback from "./Feedback.vue";

/** What a booking by hand is for, and for whom. */
const note = defineModel<BookingNote>({ required: true });
/** Name of the person already chosen, who may be missing in the list. */
const props = defineProps<{ chosen?: string | null }>();
const session = useSession();
const { run, error } = useTask();
const people = ref<PersonLabel[]>([]);
const { contactId } = note.value;
const missing = () =>
  !!contactId && !people.value.some(({ id }) => id === contactId);

onMounted(() => {
  if (session.has("person.read"))
    void run(async () => {
      people.value = await result(api.GET("/api/people"));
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
  <label v-if="people.length || contactId" class="field"
    >{{ $t("resources.contact")
    }}<select v-model="note.contactId" aria-describedby="note-hint">
      <option :value="null">{{ $t("resources.noContact") }}</option>
      <option v-if="missing()" :value="contactId">{{ props.chosen }}</option>
      <option v-for="item in people" :key="item.id" :value="item.id">
        {{ item.firstName }} {{ item.lastName }}
      </option>
    </select></label
  >
  <p id="note-hint" class="muted">{{ $t("resources.noteHint") }}</p>
</template>

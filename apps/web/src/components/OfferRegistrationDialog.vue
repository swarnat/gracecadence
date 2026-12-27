<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api, result } from "../api";
import { useLatest } from "../latest";
import { useTask } from "../task";
import type {
  PersonLabel,
  Registration,
  RegistrationForm,
  RegistrationInput,
} from "../types";
import Feedback from "./Feedback.vue";
import RegistrationDialog from "./RegistrationDialog.vue";

const open = defineModel<boolean>({ required: true });
const props = defineProps<{
  offerId: string;
  name: string;
  /** Current registrations; their people cannot be registered again. */
  registrations: Pick<Registration, "person">[];
}>();
const emit = defineEmits<{ saved: [registrations: Registration[]] }>();
const { run, busy, error } = useTask();

const contacts = ref<PersonLabel[]>([]);
const contactId = ref("");
const form = ref<RegistrationForm>();
const available = computed(() => {
  const registered = props.registrations.map(({ person }) => person.id);
  return form.value?.people.filter(({ id }) => !registered.includes(id));
});
/** Stays the same object while nothing changes, so that entries are kept. */
const offer = computed({
  get: () =>
    open.value
      ? {
          id: props.offerId,
          name: props.name,
          roles: form.value?.roles ?? [],
          fields: form.value?.fields ?? [],
          registrations: props.registrations,
        }
      : undefined,
  set: (value) => {
    open.value = !!value;
  },
});

watch(open, (opened) => {
  if (!opened) return;
  contactId.value = "";
  void run(async () => {
    contacts.value = await result(api.GET("/api/people"));
  });
});
const latest = useLatest((signal, id: string, contact: string) =>
  result(
    api.GET("/api/offers/{id}/registrations/form", {
      params: { path: { id }, query: { contactId: contact } },
      signal,
    }),
  ),
);
watch(contactId, (contact) => {
  form.value = undefined;
  latest.abort();
  if (contact)
    void run(async () => {
      form.value = (await latest.run(props.offerId, contact)) ?? form.value;
    });
});

async function send({ id, entries }: RegistrationInput) {
  const saved = await result(
    api.POST("/api/offers/{id}/registrations", {
      params: { path: { id: props.offerId } },
      body: { id, entries, contactId: contactId.value },
    }),
  );
  emit("saved", saved);
}
</script>

<template>
  <RegistrationDialog v-model="offer" :people="form?.people ?? []" :send="send">
    <Feedback :busy="busy" :error="error" />
    <label class="field"
      >{{ $t("offers.registrations.contact") }}
      <select v-model="contactId" required>
        <option value="">{{ $t("common.choose") }}</option>
        <option v-for="item in contacts" :key="item.id" :value="item.id">
          {{ item.firstName }} {{ item.lastName }}
        </option>
      </select>
    </label>
    <p class="muted">{{ $t("offers.registrations.contactHint") }}</p>
    <p v-if="available && !available.length" class="muted">
      {{ $t("offers.registrations.allRegistered") }}
    </p>
  </RegistrationDialog>
</template>

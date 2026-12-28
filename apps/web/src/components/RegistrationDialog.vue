<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api, result } from "../api";
import { useLatest } from "../latest";
import type { RegistrationTarget } from "../registration-entries";
import { useSession } from "../session";
import { useTask } from "../task";
import type { PersonLabel, Registration, RegistrationForm } from "../types";
import Feedback from "./Feedback.vue";
import GuestRegistrationForm from "./GuestRegistrationForm.vue";
import KnownRegistrationForm from "./KnownRegistrationForm.vue";

type Mode = "own" | "known" | "guest";
/** The offer to register for; undefined closes the dialog. */
const offer = defineModel<RegistrationTarget>();
const emit = defineEmits<{
  saved: [registrations: Registration[], mode: Mode];
}>();
const session = useSession();
const { run, busy, error } = useTask();

const unregistered = (people: PersonLabel[]) =>
  people.filter(
    ({ id }) => !offer.value?.registrations.some((r) => r.person.id === id),
  );
const modes = computed(() => {
  const { own, manageable = false } = offer.value ?? {};
  const allowed: Record<Mode, boolean> = {
    own: !!own && unregistered(own.people).length > 0,
    known: manageable && session.has("person.read"),
    guest: manageable,
  };
  return (["own", "known", "guest"] as const).filter((mode) => allowed[mode]);
});
const mode = ref<Mode>();
const contacts = ref<PersonLabel[]>([]);
const contactId = ref("");
const form = ref<RegistrationForm>();
const people = computed(() => unregistered(form.value?.people ?? []));
const sending = ref(false);

const latest = useLatest((signal, id: string, contact?: string) =>
  result(
    api.GET("/api/offers/{id}/registrations/form", {
      params: { path: { id }, query: { contactId: contact } },
      signal,
    }),
  ),
);
watch(offer, (opened, previous) => {
  if (opened?.id === previous?.id) return;
  contacts.value = [];
  contactId.value = "";
  mode.value = modes.value[0];
});
watch([() => offer.value?.id, mode, contactId], ([id, chosen, contact]) => {
  form.value = undefined;
  latest.abort();
  if (!id || !chosen) return;
  if (chosen === "own") {
    form.value = offer.value?.own;
    return;
  }
  void run(async () => {
    if (chosen === "known" && !contact) {
      if (!contacts.value.length)
        contacts.value = await result(api.GET("/api/people"));
      return;
    }
    const loaded = await latest.run(
      id,
      chosen === "known" ? contact : undefined,
    );
    form.value = loaded ?? form.value;
  });
});

function close() {
  offer.value = undefined;
}
async function finish(work: (id: string) => Promise<Registration[]>) {
  const { value: current } = offer;
  const { value: chosen } = mode;
  if (!current || !chosen) return;
  sending.value = true;
  try {
    const saved = await work(current.id);
    close();
    emit("saved", saved, chosen);
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <!-- Stays open while sending, so that no answer gets lost. -->
  <q-dialog
    :model-value="!!offer"
    :persistent="sending"
    @update:model-value="close"
  >
    <q-card v-if="offer" class="dialog-panel stack">
      <h2>{{ $t("registrations.dialogTitle", { name: offer.name }) }}</h2>
      <fieldset v-if="modes.length > 1" class="stack" :disabled="sending">
        <legend>{{ $t("registrations.modeTitle") }}</legend>
        <label v-for="item in modes" :key="item" class="check"
          ><input v-model="mode" type="radio" name="mode" :value="item" />
          {{ $t("registrations.modes." + item) }}</label
        >
      </fieldset>
      <template v-if="mode === 'known'">
        <label class="field"
          >{{ $t("offers.registrations.contact") }}
          <select v-model="contactId" :disabled="sending" required>
            <option value="">{{ $t("common.choose") }}</option>
            <option v-for="item in contacts" :key="item.id" :value="item.id">
              {{ item.firstName }} {{ item.lastName }}
            </option>
          </select>
        </label>
        <p class="muted">{{ $t("offers.registrations.contactHint") }}</p>
      </template>
      <Feedback :busy="busy" :error="error" />
      <template v-if="form">
        <GuestRegistrationForm
          v-if="mode === 'guest'"
          :questions="form"
          staff
          :send="
            (body) =>
              finish((id) =>
                result(
                  api.POST('/api/offers/{id}/registrations/guests', {
                    params: { path: { id } },
                    body,
                  }),
                ),
              )
          "
          @cancel="close"
        />
        <p v-else-if="!people.length" class="muted">
          {{ $t("offers.registrations.allRegistered") }}
        </p>
        <KnownRegistrationForm
          v-else
          :key="mode + contactId"
          :people="people"
          :questions="form"
          :send="
            (input) =>
              finish((id) =>
                result(
                  mode === 'own'
                    ? api.POST('/api/registrations', {
                        body: { ...input, offerId: id },
                      })
                    : api.POST('/api/offers/{id}/registrations', {
                        params: { path: { id } },
                        body: { ...input, contactId },
                      }),
                ),
              )
          "
          @cancel="close"
        />
      </template>
    </q-card>
  </q-dialog>
</template>

<style scoped src="./registration-form.css"></style>

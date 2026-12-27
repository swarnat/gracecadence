<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { activeValues } from "../event-fields";
import { useTask } from "../task";
import type {
  FieldValues,
  OpenOffer,
  PersonLabel,
  Registration,
  RegistrationInput,
} from "../types";
import EventFieldInputs from "./EventFieldInputs.vue";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";

type Entry = {
  person: PersonLabel;
  selected: boolean;
  roleId: string;
  values: FieldValues;
};

/** The offer to register for; undefined closes the dialog. */
const offer = defineModel<
  Pick<OpenOffer, "id" | "name" | "roles" | "fields"> & {
    registrations: Pick<Registration, "person">[];
  }
>();
const props = defineProps<{
  /** Whom the actor may register. */
  people: PersonLabel[];
  /** Stores the registration. */
  send: (input: RegistrationInput) => Promise<unknown>;
}>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const { run, busy, error } = useTask();

/** Stays the same while the dialog is open, so a retry registers only once. */
const submissionId = ref("");
const entries = ref<Entry[]>([]);
const selected = computed(() =>
  entries.value.filter((entry) => entry.selected),
);
watch([offer, () => props.people], ([opened]) => {
  if (!opened) return;
  submissionId.value = crypto.randomUUID();
  const registered = opened.registrations.map(({ person }) => person.id);
  const available = props.people.filter(({ id }) => !registered.includes(id));
  entries.value = available.map((person) => ({
    person,
    selected: available.length === 1,
    roleId: opened.roles.length === 1 ? (opened.roles[0]?.id ?? "") : "",
    values: {},
  }));
});

function submit() {
  return run(async () => {
    const { value: current } = offer;
    if (!current) return;
    if (!selected.value.length) throw new Error(t("registrations.choose"));
    await props.send({
      id: submissionId.value,
      offerId: current.id,
      entries: selected.value.map(({ person, roleId, values }) => ({
        personId: person.id,
        roleId,
        values: Object.fromEntries(
          Object.entries(activeValues(current.fields, values)).flatMap(
            ([id, value]) => (value === null ? [] : [[id, value]]),
          ),
        ),
      })),
    });
    offer.value = undefined;
    emit("saved");
  });
}
</script>

<template>
  <!-- A late answer must not reopen a dialog closed while sending. -->
  <q-dialog
    :model-value="!!offer"
    :persistent="busy"
    @update:model-value="offer = undefined"
  >
    <q-card v-if="offer" class="dialog-panel">
      <form class="stack" @submit.prevent="submit">
        <h2>{{ $t("registrations.dialogTitle", { name: offer.name }) }}</h2>
        <Feedback :busy="busy" :error="error" />
        <slot />
        <fieldset v-if="entries.length" class="stack">
          <legend>{{ $t("registrations.who") }}</legend>
          <label v-for="entry in entries" :key="entry.person.id" class="check"
            ><input v-model="entry.selected" type="checkbox" />
            {{ entry.person.firstName }} {{ entry.person.lastName }}</label
          >
          <p v-if="entries.length > 1" class="muted">
            {{ $t("registrations.together") }}
          </p>
        </fieldset>
        <template v-if="offer.roles.length > 1 || offer.fields.length">
          <fieldset
            v-for="entry in selected"
            :key="entry.person.id"
            class="stack"
          >
            <legend>
              {{ entry.person.firstName }} {{ entry.person.lastName }}
            </legend>
            <label v-if="offer.roles.length > 1" class="field"
              >{{ $t("registrations.role") }}
              <select v-model="entry.roleId" required>
                <option value="">{{ $t("common.choose") }}</option>
                <option
                  v-for="role in offer.roles"
                  :key="role.id"
                  :value="role.id"
                >
                  {{ role.name }}
                </option>
              </select></label
            >
            <EventFieldInputs v-model="entry.values" :fields="offer.fields" />
          </fieldset>
        </template>
        <FormActions
          :label="$t('registrations.submit')"
          :busy="busy"
          cancelable
          :cancel-disabled="busy"
          @cancel="offer = undefined"
        />
      </form>
    </q-card>
  </q-dialog>
</template>

<style scoped>
fieldset {
  margin: 0;
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
}
p {
  margin: 0;
}
</style>

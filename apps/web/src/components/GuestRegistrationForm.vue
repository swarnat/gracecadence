<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { guestEntryLimit } from "@gemeinde/contracts/guest-registrations";
import { activeValues } from "../event-fields";
import { useTask } from "../task";
import type {
  FieldValues,
  PublicOfferDetails,
  StaffGuestInput,
} from "../types";
import EventFieldInputs from "./EventFieldInputs.vue";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";

type Entry = {
  key: string;
  /** Whether the contact takes part themselves. */
  self: boolean;
  firstName: string;
  lastName: string;
  birthDate: string;
  roleId: string;
  values: FieldValues;
};

const props = defineProps<{
  offer: Pick<PublicOfferDetails, "roles" | "fields" | "minAge" | "maxAge">;
  /** Whether the staff fills in the form for somebody else. */
  staff?: boolean;
  /** Stores the registration; `website` traps programs. */
  send: (input: StaffGuestInput, website: string) => Promise<void>;
}>();
const emit = defineEmits<{ cancel: [] }>();
/** Labels that address either the guest or the staff. */
const label = (key: string) =>
  t((props.staff ? "guest.staff." : "guest.") + key);
const { t } = useI18n();
const { run, busy, error } = useTask();

/** Stays the same while the form is open, so a retry registers only once. */
const requestId = crypto.randomUUID();
const contact = ref({ firstName: "", lastName: "", email: "", phone: "" });
const website = ref("");
const blank = (self: boolean): Entry => ({
  key: crypto.randomUUID(),
  self,
  firstName: "",
  lastName: "",
  birthDate: "",
  roleId:
    props.offer.roles.length === 1 ? (props.offer.roles[0]?.id ?? "") : "",
  values: {},
});
const entries = ref<Entry[]>([blank(true)]);
const self = computed({
  get: () => entries.value.some((entry) => entry.self),
  set: (takesPart) => {
    const others = entries.value.filter((entry) => !entry.self);
    entries.value = takesPart ? [blank(true), ...others] : others;
  },
});
const others = computed(() => entries.value.filter((entry) => !entry.self));
const aged = computed(
  () => props.offer.minAge !== null || props.offer.maxAge !== null,
);
/** Number of a person in the form, without the contact. */
const numberOf = (entry: Entry) => others.value.indexOf(entry) + 1;
function remove({ key }: Entry) {
  entries.value = entries.value.filter((entry) => entry.key !== key);
}

function submit() {
  return run(async () => {
    if (!entries.value.length) throw new Error(t("guest.choose"));
    const { email, phone, ...person } = contact.value;
    await props.send(
      {
        id: requestId,
        contact: { ...person, email: email || null, phone: phone || null },
        entries: entries.value.map((entry) => ({
          person: entry.self
            ? null
            : { firstName: entry.firstName, lastName: entry.lastName },
          birthDate: entry.birthDate || null,
          roleId: entry.roleId,
          values: Object.fromEntries(
            Object.entries(
              activeValues(props.offer.fields, entry.values),
            ).flatMap(([field, value]) =>
              value === null ? [] : [[field, value]],
            ),
          ),
        })),
      },
      website.value,
    );
  });
}
</script>

<template>
  <form class="stack" :aria-label="label('title')" @submit.prevent="submit">
    <h2>{{ label("title") }}</h2>
    <fieldset class="stack">
      <legend>{{ label("contact") }}</legend>
      <label class="field"
        >{{ $t("guest.firstName") }}
        <input
          v-model="contact.firstName"
          :autocomplete="staff ? 'off' : 'given-name'"
          maxlength="150"
          required
        />
      </label>
      <label class="field"
        >{{ $t("guest.lastName") }}
        <input
          v-model="contact.lastName"
          :autocomplete="staff ? 'off' : 'family-name'"
          maxlength="150"
          required
        />
      </label>
      <label class="field"
        >{{ label("email") }}
        <input
          v-model="contact.email"
          type="email"
          :autocomplete="staff ? 'off' : 'email'"
          maxlength="254"
          :required="!staff"
        />
      </label>
      <p class="muted">{{ label("contactHint") }}</p>
      <label class="field"
        >{{ $t("guest.phone") }}
        <input
          v-model="contact.phone"
          type="tel"
          :autocomplete="staff ? 'off' : 'tel'"
          maxlength="300"
        />
      </label>
      <!-- Only programs that fill in every field find this one. -->
      <div v-if="!staff" class="trap" aria-hidden="true">
        <label
          >{{ $t("guest.website") }}
          <input
            v-model="website"
            name="website"
            tabindex="-1"
            autocomplete="off"
          />
        </label>
      </div>
      <label class="check"
        ><input v-model="self" type="checkbox" /> {{ label("self") }}</label
      >
    </fieldset>
    <template v-for="entry in entries" :key="entry.key">
      <fieldset
        v-if="
          !entry.self || aged || offer.roles.length > 1 || offer.fields.length
        "
        class="stack"
      >
        <legend>
          {{
            entry.self
              ? label("you")
              : $t("guest.person", { number: numberOf(entry) })
          }}
        </legend>
        <template v-if="!entry.self">
          <label class="field"
            >{{ $t("guest.firstName") }}
            <input v-model="entry.firstName" maxlength="150" required />
          </label>
          <label class="field"
            >{{ $t("guest.lastName") }}
            <input v-model="entry.lastName" maxlength="150" required />
          </label>
        </template>
        <label v-if="aged" class="field"
          >{{ $t("guest.birthDate") }}
          <input v-model="entry.birthDate" type="date" required />
        </label>
        <label v-if="offer.roles.length > 1" class="field"
          >{{ $t("registrations.role") }}
          <select v-model="entry.roleId" required>
            <option value="">{{ $t("common.choose") }}</option>
            <option v-for="role in offer.roles" :key="role.id" :value="role.id">
              {{ role.name }}
            </option>
          </select>
        </label>
        <EventFieldInputs v-model="entry.values" :fields="offer.fields" />
        <div v-if="!entry.self" class="actions">
          <q-btn
            flat
            no-caps
            color="negative"
            :label="$t('guest.removePerson')"
            :aria-label="$t('guest.removeLabel', { number: numberOf(entry) })"
            @click="remove(entry)"
          />
        </div>
      </fieldset>
    </template>
    <div>
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('guest.addPerson')"
        :disable="entries.length >= guestEntryLimit"
        @click="entries.push(blank(false))"
      />
    </div>
    <p v-if="entries.length > 1" class="muted">
      {{ $t("registrations.together") }}
    </p>
    <p class="muted">{{ label("privacy") }}</p>
    <Feedback :busy="busy" :error="error" />
    <FormActions
      :label="label('submit')"
      :busy="busy"
      cancelable
      :cancel-disabled="busy"
      @cancel="emit('cancel')"
    />
  </form>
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
.trap {
  position: absolute;
  left: -10000px;
}
</style>

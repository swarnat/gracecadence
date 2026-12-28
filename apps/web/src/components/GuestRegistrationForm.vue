<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { guestEntryLimit } from "@gemeinde/contracts/guest-registrations";
import {
  answersInput,
  blankAnswers,
  type RegistrationQuestions,
} from "../registration-entries";
import { useTask } from "../task";
import type { StaffGuestInput } from "../types";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import RegistrationAnswers from "./RegistrationAnswers.vue";

type Answers = ReturnType<typeof blankAnswers>;
type PersonName = { firstName: string; lastName: string };
type Entry = {
  key: string;
  firstName: string;
  lastName: string;
  /** Whether they are a child of the contact. */
  child: boolean;
  answers: Answers;
};

const props = defineProps<{
  questions: RegistrationQuestions;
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
/** Whether the contact takes part themselves, with these answers. */
const self = ref(true);
const own = ref(blankAnswers(props.questions));
const blank = (): Entry => ({
  key: crypto.randomUUID(),
  firstName: "",
  lastName: "",
  child: false,
  answers: blankAnswers(props.questions),
});
/** Everybody else who takes part. */
const others = ref<Entry[]>([]);
watch(self, (takesPart) => {
  // Somebody has to take part, so ask right away for whom the contact asks.
  if (!takesPart && !others.value.length) others.value.push(blank());
  if (takesPart)
    others.value = others.value.filter(
      ({ firstName, lastName }) => firstName || lastName,
    );
});
const count = computed(() => others.value.length + (self.value ? 1 : 0));
function remove({ key }: Entry) {
  others.value = others.value.filter((entry) => entry.key !== key);
}
const entryInput = (person: PersonName | null, answers: Answers) => ({
  person,
  birthDate: answers.birthDate || null,
  ...answersInput(props.questions, answers),
});

function submit() {
  return run(async () => {
    const { email, phone, ...person } = contact.value;
    await props.send(
      {
        id: requestId,
        contact: { ...person, email: email || null, phone: phone || null },
        entries: [
          ...(self.value ? [entryInput(null, own.value)] : []),
          ...others.value.map(({ firstName, lastName, child, answers }) => ({
            ...entryInput({ firstName, lastName }, answers),
            ...(child ? { child } : {}),
          })),
        ],
      },
      website.value,
    );
  });
}
</script>

<template>
  <form class="stack" @submit.prevent="submit">
    <slot />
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
      <RegistrationAnswers
        v-if="self"
        v-model="own"
        :questions="questions"
        unrecorded
      />
    </fieldset>
    <fieldset v-for="(entry, index) in others" :key="entry.key" class="stack">
      <legend>{{ $t("guest.person", { number: index + 1 }) }}</legend>
      <label class="field"
        >{{ $t("guest.firstName") }}
        <input v-model="entry.firstName" maxlength="150" required />
      </label>
      <label class="field"
        >{{ $t("guest.lastName") }}
        <input v-model="entry.lastName" maxlength="150" required />
      </label>
      <label v-if="staff" class="check"
        ><input v-model="entry.child" type="checkbox" />
        {{ $t("guest.staff.child") }}</label
      >
      <RegistrationAnswers
        v-model="entry.answers"
        :questions="questions"
        unrecorded
      />
      <div v-if="count > 1" class="actions">
        <q-btn
          flat
          no-caps
          color="negative"
          :label="$t('guest.removePerson')"
          :aria-label="$t('guest.removeLabel', { number: index + 1 })"
          @click="remove(entry)"
        />
      </div>
    </fieldset>
    <div>
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('guest.addPerson')"
        :disable="count >= guestEntryLimit"
        @click="others.push(blank())"
      />
    </div>
    <p v-if="staff" class="muted">{{ $t("guest.staff.addHint") }}</p>
    <p v-if="count > 1" class="muted">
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

<style scoped src="./registration-form.css"></style>
<style scoped>
.trap {
  position: absolute;
  left: -10000px;
}
</style>

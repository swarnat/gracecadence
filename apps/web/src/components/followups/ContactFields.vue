<script setup lang="ts">
import type { ContactForm, StaffContactInput } from "../../types";

/** What somebody tells when they want to be contacted. */
const draft = defineModel<StaffContactInput>({ required: true });
defineProps<{
  form: ContactForm;
  /** Whether somebody else fills it in. */
  staff?: boolean;
}>();
</script>

<template>
  <label class="field"
    >{{ $t("guest.firstName") }}
    <input
      v-model="draft.firstName"
      :autocomplete="staff ? 'off' : 'given-name'"
      maxlength="150"
      required
    />
  </label>
  <label class="field"
    >{{ $t("guest.lastName") }}
    <input
      v-model="draft.lastName"
      :autocomplete="staff ? 'off' : 'family-name'"
      maxlength="150"
      required
    />
  </label>
  <label class="field"
    >{{ $t("contact.email") }}
    <input
      v-model="draft.email"
      type="email"
      :autocomplete="staff ? 'off' : 'email'"
      maxlength="254"
      :required="!draft.phone"
      aria-describedby="contact-reachable"
    />
  </label>
  <label class="field"
    >{{ $t("contact.phone") }}
    <input
      v-model="draft.phone"
      type="tel"
      :autocomplete="staff ? 'off' : 'tel'"
      maxlength="300"
      :required="!draft.email"
      aria-describedby="contact-reachable"
    />
  </label>
  <small id="contact-reachable" class="muted">{{
    $t("contact.reachable")
  }}</small>
  <label v-if="form.campuses.length" class="field"
    >{{ $t("contact.campus") }}
    <select v-model="draft.campusId">
      <option :value="null">{{ $t("contact.noChoice") }}</option>
      <option v-for="{ id, name } in form.campuses" :key="id" :value="id">
        {{ name }}
      </option>
    </select>
  </label>
  <label v-if="form.occasions.length" class="field"
    >{{ $t("contact.occasion") }}
    <select v-model="draft.occasionId">
      <option :value="null">{{ $t("contact.noChoice") }}</option>
      <option v-for="{ id, name } in form.occasions" :key="id" :value="id">
        {{ name }}
      </option>
    </select>
  </label>
  <label class="field"
    >{{ $t("contact.message") }}
    <textarea v-model="draft.message" rows="5" maxlength="5000" required />
  </label>
</template>

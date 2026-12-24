<script setup lang="ts">
import {
  offerAgeRange,
  offerApproval,
  offerCapacityRange,
  offerInput,
} from "@gemeinde/contracts/registrations";
import { ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useTask } from "../task";
import type { OfferGroup, OfferInput } from "../types";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";

/** An emptied number field yields an empty string. */
type Draft = Omit<OfferInput, "minAge" | "maxAge"> & {
  minAge: number | "" | null;
  maxAge: number | "" | null;
};
const defaultCapacity = 20;

/** Group whose registration is edited; undefined closes the dialog. */
const group = defineModel<OfferGroup>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const { run, busy, error } = useTask();

function draftOf(offer: OfferGroup["offer"] | undefined): Draft {
  if (!offer)
    return {
      startsOn: "",
      endsOn: "",
      deadline: "",
      capacity: defaultCapacity,
      occupyingRoleIds: [],
      approval: "AUTOMATIC",
      strictOrder: false,
      minAge: null,
      maxAge: null,
    };
  // Parsing copies the terms and drops the id and revision.
  return offerInput.parse(offer);
}
const draft = ref(draftOf(undefined));
watch(group, (opened) => {
  draft.value = draftOf(opened?.offer);
});

const age = (value: Draft["minAge"]) => (value === "" ? null : value);
function save() {
  return run(async () => {
    if (!group.value) return;
    if (!draft.value.occupyingRoleIds.length)
      throw new Error(t("offers.chooseRole"));
    const terms: OfferInput = {
      ...draft.value,
      minAge: age(draft.value.minAge),
      maxAge: age(draft.value.maxAge),
    };
    const { id: groupId, offer } = group.value;
    if (offer)
      await result(
        api.PATCH("/api/offers/{id}", {
          params: { path: { id: offer.id } },
          body: { ...terms, revision: offer.revision },
        }),
      );
    else await result(api.POST("/api/offers", { body: { ...terms, groupId } }));
    group.value = undefined;
    emit("saved");
  });
}
</script>

<template>
  <q-dialog :model-value="!!group" @update:model-value="group = undefined">
    <q-card v-if="group" class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ group.name }}</h2>
        <Feedback :busy="busy" :error="error" />
        <div class="fields">
          <label class="field"
            >{{ $t("offers.startsOn") }}
            <input v-model="draft.startsOn" type="date" required
          /></label>
          <label class="field"
            >{{ $t("offers.endsOn") }}
            <input
              v-model="draft.endsOn"
              type="date"
              :min="draft.startsOn"
              required
          /></label>
          <label class="field"
            >{{ $t("offers.deadline") }}
            <input
              v-model="draft.deadline"
              type="date"
              :max="draft.endsOn"
              required
          /></label>
          <label class="field"
            >{{ $t("offers.capacity") }}
            <input
              v-model.number="draft.capacity"
              type="number"
              :min="offerCapacityRange.min"
              :max="offerCapacityRange.max"
              required
          /></label>
        </div>
        <fieldset class="stack">
          <legend>{{ $t("offers.occupyingRoles") }}</legend>
          <label v-for="role in group.roles" :key="role.id" class="check"
            ><input
              v-model="draft.occupyingRoleIds"
              type="checkbox"
              :value="role.id"
            />
            {{ role.name }}</label
          >
          <p class="muted">{{ $t("offers.occupyingRolesHint") }}</p>
        </fieldset>
        <label class="field"
          >{{ $t("offers.approval") }}
          <select v-model="draft.approval">
            <option
              v-for="entry in offerApproval.options"
              :key="entry"
              :value="entry"
            >
              {{ $t("offers." + entry) }}
            </option>
          </select></label
        >
        <label class="check"
          ><input
            v-model="draft.strictOrder"
            type="checkbox"
            aria-describedby="offer-order-hint"
          />
          {{ $t("offers.strictOrder") }}</label
        >
        <p id="offer-order-hint" class="muted">
          {{ $t("offers.strictOrderHint") }}
        </p>
        <div class="fields">
          <label class="field"
            >{{ $t("offers.minAge") }}
            <input
              v-model.number="draft.minAge"
              type="number"
              v-bind="offerAgeRange"
              aria-describedby="offer-age-hint"
          /></label>
          <label class="field"
            >{{ $t("offers.maxAge") }}
            <input
              v-model.number="draft.maxAge"
              type="number"
              v-bind="offerAgeRange"
              aria-describedby="offer-age-hint"
          /></label>
        </div>
        <p id="offer-age-hint" class="muted">{{ $t("offers.ageHint") }}</p>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="group = undefined"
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

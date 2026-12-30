<script setup lang="ts">
import {
  defaultOfferType,
  offerAgeRange,
  offerApproval,
  offerCapacityRange,
  offerDescriptionLimit,
  offerInput,
} from "@gemeinde/contracts/registrations";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useTask } from "../task";
import type { NamedRecord, OfferGroup, OfferInput, OfferType } from "../types";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import FormDialog from "./FormDialog.vue";

/** An emptied number field yields an empty string. */
type Draft = Omit<OfferInput, "minAge" | "maxAge"> & {
  minAge: number | "" | null;
  maxAge: number | "" | null;
};
const defaultCapacity = 20;

/** Group whose registration is edited, or a new one; undefined closes. */
const group = defineModel<OfferGroup | "new">();
const props = withDefaults(
  defineProps<{
    /** Group types a new offer may have. */
    types?: OfferType[];
    /** Campuses the actor may create offers for. */
    campuses?: NamedRecord[];
    /** Whether a new offer may do without a campus. */
    campusOptional?: boolean;
  }>(),
  { types: () => [], campuses: () => [] },
);
const emit = defineEmits<{ saved: []; created: [] }>();
const { t } = useI18n();
const { run, busy, error } = useTask();

const identity = ref({ name: "", typeId: "", campusId: null as string | null });
const roles = computed(() =>
  group.value === "new"
    ? (props.types.find(({ id }) => id === identity.value.typeId)?.roles ?? [])
    : (group.value?.roles ?? []),
);
/** The usual participants; other role names need a choice. */
const suggestedRoleIds = () =>
  roles.value
    .filter(({ name }) => name === defaultOfferType.roles[0])
    .map(({ id }) => id);

function draftOf(offer: OfferGroup["offer"]): Draft {
  if (!offer)
    return {
      startsOn: "",
      endsOn: "",
      deadline: "",
      capacity: defaultCapacity,
      occupyingRoleIds: suggestedRoleIds(),
      approval: "AUTOMATIC",
      strictOrder: false,
      minAge: null,
      maxAge: null,
      description: "",
    };
  // Parsing copies the terms and drops the id and revision.
  return offerInput.parse(offer);
}
const draft = ref(draftOf(null));
watch(group, (opened, previous) => {
  // A group created while saving keeps the terms already entered.
  if (!opened || previous) return;
  identity.value = {
    name: "",
    typeId: props.types[0]?.id ?? "",
    campusId: props.campusOptional ? null : (props.campuses[0]?.id ?? null),
  };
  draft.value = draftOf(opened === "new" ? null : opened.offer);
});
function changeType() {
  draft.value.occupyingRoleIds = suggestedRoleIds();
}

/** Creates the group; the dialog then configures it, also after an error. */
async function createGroup() {
  const { id, name, state, type } = await result(
    api.POST("/api/groups", { body: { ...identity.value, state: "ACTIVE" } }),
  );
  const created: OfferGroup = {
    canRead: true,
    canManage: true,
    canPublish: false,
    id,
    name,
    state,
    type: { id: type.id, name: type.name },
    roles: type.roles,
    offer: null,
  };
  group.value = created;
  emit("created");
  return created;
}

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
    const { id: groupId, offer } =
      group.value === "new" ? await createGroup() : group.value;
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
  <!-- A late answer must not reopen a dialog closed while saving. -->
  <FormDialog
    :model-value="!!group"
    :busy="busy"
    @update:model-value="group = undefined"
  >
    <q-card v-if="group" class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ group === "new" ? $t("offers.add") : group.name }}</h2>
        <Feedback :busy="busy" :error="error" />
        <template v-if="group === 'new'">
          <label class="field"
            >{{ $t("common.name") }}
            <input v-model="identity.name" maxlength="150" required
          /></label>
          <div v-if="types.length > 1 || campuses.length" class="fields">
            <label v-if="types.length > 1" class="field"
              >{{ $t("group.type") }}
              <select v-model="identity.typeId" required @change="changeType">
                <option v-for="item in types" :key="item.id" :value="item.id">
                  {{ item.name }}
                </option>
              </select></label
            >
            <label v-if="campuses.length" class="field"
              >{{ $t("person.campusId") }}
              <select v-model="identity.campusId">
                <option v-if="campusOptional" :value="null">
                  {{ $t("common.none") }}
                </option>
                <option
                  v-for="item in campuses"
                  :key="item.id"
                  :value="item.id"
                >
                  {{ item.name }}
                </option>
              </select></label
            >
          </div>
        </template>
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
        <label class="field"
          >{{ $t("offers.description") }}
          <textarea
            v-model="draft.description"
            rows="4"
            :maxlength="offerDescriptionLimit"
            aria-describedby="offer-description-hint"
          ></textarea>
        </label>
        <p id="offer-description-hint" class="muted">
          {{ $t("offers.descriptionHint") }}
        </p>
        <fieldset class="stack">
          <legend>{{ $t("offers.occupyingRoles") }}</legend>
          <label v-for="role in roles" :key="role.id" class="check"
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
          :cancel-disabled="busy"
          @cancel="group = undefined"
        />
      </form>
    </q-card>
  </FormDialog>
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

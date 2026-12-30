<script setup lang="ts">
import { offerFieldLevelRange } from "@gemeinde/contracts/registrations";
import { computed, ref, watch } from "vue";
import { api, result } from "../api";
import {
  blankField,
  displayValue,
  fieldDefinition,
  fieldDraft,
  type FieldDraft,
} from "../event-fields";
import { useLatest } from "../latest";
import { useSession } from "../session";
import { useTask } from "../task";
import type { OfferField, OfferFields } from "../types";
import { levelOptions } from "./access/access";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import FormDialog from "./FormDialog.vue";
import FormFieldEditor from "./FormFieldEditor.vue";
import OfferStandardFields from "./OfferStandardFields.vue";

const props = defineProps<{
  offerId: string;
  /** Changes whenever somebody saved the offer. */
  revision: number;
  /** Whether the offer has age limits. */
  aged: boolean;
  /** Whether participants choose between several roles. */
  choosesRole: boolean;
}>();
const emit = defineEmits<{ saved: [] }>();
const session = useSession();
const { run, busy, error } = useTask();

const levels = levelOptions.filter(
  (level) =>
    level >= offerFieldLevelRange.min && level <= offerFieldLevelRange.max,
);
const loaded = ref<OfferFields>();
const active = computed(
  () => loaded.value?.fields.filter(({ archived }) => !archived) ?? [],
);
/** The fields being edited; undefined closes the dialog. */
const drafts = ref<FieldDraft<OfferField>[]>();
const savedIds = computed(() => loaded.value?.fields.map(({ id }) => id) ?? []);

const latest = useLatest((signal, id: string) =>
  result(
    api.GET("/api/offers/{id}/fields", { params: { path: { id } }, signal }),
  ),
);
watch(
  () => [props.offerId, props.revision] as const,
  ([id], previous) => {
    if (previous?.[0] !== id) loaded.value = undefined;
    void run(async () => {
      loaded.value = (await latest.run(id)) ?? loaded.value;
    });
  },
  { immediate: true },
);

function save() {
  return run(async () => {
    if (!loaded.value || !drafts.value) return;
    loaded.value = await result(
      api.PUT("/api/offers/{id}/fields", {
        params: { path: { id: props.offerId } },
        body: {
          revision: loaded.value.revision,
          fields: drafts.value.map(fieldDefinition),
        },
      }),
    );
    drafts.value = undefined;
    emit("saved");
  });
}
</script>

<template>
  <section class="panel stack" :aria-label="$t('offers.fields.title')">
    <div class="toolbar">
      <h2>{{ $t("offers.fields.title") }}</h2>
      <q-btn
        v-if="loaded && !session.readOnly"
        color="primary"
        outline
        no-caps
        :label="$t('offers.fields.edit')"
        :disable="busy"
        @click="drafts = loaded.fields.map(fieldDraft)"
      />
    </div>
    <Feedback v-if="!drafts" :busy="busy" :error="error" />
    <template v-if="loaded">
      <p class="muted">
        {{
          $t(active.length ? "offers.fields.summary" : "offers.fields.empty")
        }}
      </p>
      <div v-if="active.length" class="table-scroll">
        <table>
          <thead>
            <tr>
              <th>{{ $t("events.fields.label") }}</th>
              <th>{{ $t("events.fields.kind") }}</th>
              <th>{{ $t("events.fields.required") }}</th>
              <th>{{ $t("events.fields.defaultValue") }}</th>
              <th>{{ $t("offers.fields.level") }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="field in active" :key="field.id">
              <td>{{ field.label }}</td>
              <td>
                {{ $t("events.kinds." + field.kind)
                }}<template v-if="field.options.length"
                  >: {{ field.options.join(", ") }}</template
                >
              </td>
              <td>{{ $t(field.required ? "common.yes" : "common.no") }}</td>
              <td>{{ displayValue(field.kind, field.defaultValue) }}</td>
              <td>{{ $t(`access.levels.${field.level}`) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
  <FormDialog
    :model-value="!!drafts"
    :busy="busy"
    @update:model-value="drafts = undefined"
  >
    <q-card v-if="drafts" class="dialog-panel dialog-panel--wide">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t("offers.fields.edit") }}</h2>
        <Feedback :busy="busy" :error="error" />
        <OfferStandardFields :aged="aged" :chooses-role="choosesRole" />
        <p class="muted">{{ $t("offers.fields.levelHint") }}</p>
        <FormFieldEditor
          v-model="drafts"
          :title="$t('offers.fields.editor')"
          :editable="!busy"
          :saved-fields="savedIds"
          :blank="
            () => ({ ...blankField(), level: offerFieldLevelRange.suggested })
          "
        >
          <template #flags="{ field }">
            <label class="field"
              >{{ $t("offers.fields.level") }}
              <select v-model="field.level" :disabled="busy">
                <option v-for="level in levels" :key="level" :value="level">
                  {{ $t(`access.levels.${level}`) }}
                </option>
              </select></label
            >
          </template>
        </FormFieldEditor>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          :cancel-disabled="busy"
          @cancel="drafts = undefined"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

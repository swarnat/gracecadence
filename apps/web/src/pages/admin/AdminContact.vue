<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import IconButton from "../../components/IconButton.vue";
import SearchSelect from "../../components/SearchSelect.vue";
import { personChoices } from "../../option-search";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { ContactSettings, PersonLabel } from "../../types";
import { active, useAdminStore } from "./store";

const { t } = useI18n();
const session = useSession();
const store = useAdminStore();
const { run, busy, error, notice } = useTask();
const address = new URL("/oeffentlich/kontakt", location.href).href;

const settings = ref<ContactSettings>();
const assignees = ref<PersonLabel[]>([]);
type Rule = {
  key: number;
  campusId: string | null;
  occasionId: string | null;
  responsibleId: string;
};
/** The key keeps the fields apart when a rule goes away. */
let lastKey = 0;
const rules = ref<Rule[]>([]);
const addRule = (rule: Omit<Rule, "key">) =>
  rules.value.push({ ...rule, key: ++lastKey });

async function load() {
  const saved = await result(api.GET("/api/admin/contact"));
  rules.value = [];
  for (const { campusId, occasionId, responsibleId } of saved.routes)
    addRule({ campusId, occasionId, responsibleId });
  settings.value = saved;
}
void run(async () => {
  await store.ensure("campuses");
  assignees.value = await result(api.GET("/api/follow-ups/assignees"));
  await load();
});
const people = computed(() => {
  const present = settings.value?.routes.map((route) => route.responsible);
  const all = [...assignees.value, ...(present ?? [])];
  return personChoices([
    ...new Map(all.map((person) => [person.id, person])).values(),
  ]);
});
const campuses = computed(() => [
  { id: null, name: t("contact.anyCampus") },
  ...active(store.names.campuses),
]);
const occasions = computed(() => [
  { id: null, name: t("contact.anyOccasion") },
  ...(settings.value?.occasions ?? []),
]);

const addOccasion = () =>
  settings.value?.occasions.push({ id: crypto.randomUUID(), name: "" });
function removeOccasion(index: number) {
  const [removed] = settings.value?.occasions.splice(index, 1) ?? [];
  rules.value = rules.value.filter(
    ({ occasionId }) => !occasionId || occasionId !== removed?.id,
  );
}
const save = () =>
  run(async () => {
    if (!settings.value) return;
    const { enabled, intro, consent, revision } = settings.value;
    await result(
      api.PUT("/api/admin/contact", {
        body: {
          enabled,
          intro,
          consent,
          revision,
          occasions: settings.value.occasions,
          routes: rules.value.map(
            ({ campusId, occasionId, responsibleId }) => ({
              campusId,
              occasionId,
              responsibleId,
            }),
          ),
        },
      }),
    );
    await load();
  }, "common.saved");
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <form v-if="settings" class="stack" @submit.prevent="save">
    <label class="check"
      ><input v-model="settings.enabled" type="checkbox" />
      {{ $t("contact.enabled") }}</label
    >
    <p v-if="settings.enabled" class="muted">
      {{ $t("contact.address") }} <a :href="address">{{ address }}</a>
    </p>
    <label class="field"
      >{{ $t("contact.intro") }}
      <textarea v-model="settings.intro" rows="3" maxlength="3000" />
    </label>
    <label class="field"
      >{{ $t("contact.consent") }}
      <textarea
        v-model="settings.consent"
        rows="4"
        maxlength="3000"
        required
        aria-describedby="consent-hint"
      />
    </label>
    <small id="consent-hint" class="muted">{{
      $t("contact.consentHint")
    }}</small>
    <fieldset class="rows">
      <legend>{{ $t("contact.occasions") }}</legend>
      <div
        v-for="(occasion, index) in settings.occasions"
        :key="occasion.id"
        class="row"
      >
        <input
          v-model="occasion.name"
          :aria-label="$t('contact.occasionName', { number: index + 1 })"
          maxlength="150"
          required
        />
        <IconButton
          icon="remove"
          :label="$t('contact.removeOccasion', { number: index + 1 })"
          @click="removeOccasion(index)"
        />
      </div>
      <div>
        <q-btn
          flat
          no-caps
          color="primary"
          :label="$t('contact.addOccasion')"
          @click="addOccasion"
        />
      </div>
    </fieldset>
    <fieldset class="rows">
      <legend>{{ $t("contact.routes") }}</legend>
      <small class="muted">{{ $t("contact.routesHint") }}</small>
      <div
        v-for="(rule, index) in rules"
        :key="rule.key"
        class="row"
        role="group"
        :aria-label="$t('contact.route', { number: index + 1 })"
      >
        <div class="fields">
          <label class="field"
            >{{ $t("contact.campus") }}
            <select v-model="rule.campusId">
              <option
                v-for="{ id, name } in campuses"
                :key="id ?? ''"
                :value="id"
              >
                {{ name }}
              </option>
            </select>
          </label>
          <label class="field"
            >{{ $t("contact.occasions") }}
            <select v-model="rule.occasionId">
              <option
                v-for="{ id, name } in occasions"
                :key="id ?? ''"
                :value="id"
              >
                {{ name }}
              </option>
            </select>
          </label>
          <SearchSelect
            v-model="rule.responsibleId"
            :label="$t('followUps.responsible')"
            :choices="people"
            required
          />
        </div>
        <IconButton
          icon="remove"
          :label="$t('contact.removeRoute', { number: index + 1 })"
          @click="rules.splice(index, 1)"
        />
      </div>
      <div>
        <q-btn
          flat
          no-caps
          color="primary"
          :label="$t('contact.addRoute')"
          @click="
            addRule({ campusId: null, occasionId: null, responsibleId: '' })
          "
        />
      </div>
    </fieldset>
    <FormActions
      v-if="!session.readOnly"
      :label="$t('common.save')"
      :busy="busy"
    />
  </form>
</template>

<style scoped>
.rows {
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  display: grid;
  gap: var(--space-3);
  margin: 0;
  padding: var(--space-3);
}
.row {
  align-items: center;
  display: grid;
  gap: var(--space-2);
  grid-template-columns: 1fr auto;
}
</style>

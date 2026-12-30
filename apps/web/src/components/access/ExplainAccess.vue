<script setup lang="ts">
import SearchSelect from "../SearchSelect.vue";
import { personChoices } from "../../option-search";
import {
  type Permission,
  type ScopeKind,
  scopes,
} from "@gemeinde/contracts/access";
import { type PersonField, personFields } from "@gemeinde/contracts/people";
import { keysOf } from "@gemeinde/foundation";
import { ref } from "vue";
import { api, result } from "../../api";
import FormActions from "../FormActions.vue";
import type { AccessExplanation, EventGroup, PersonLabel } from "../../types";
import { explainTarget, permissionChoices, type TargetsOf } from "./access";

const props = defineProps<{
  people: PersonLabel[];
  eventGroups: EventGroup[];
  targets: TargetsOf;
  busy: boolean;
  run: (callback: () => Promise<void>) => Promise<void>;
}>();
const fields = keysOf(personFields);
const explanation = ref<AccessExplanation>();
const personId = ref("");
const targetPersonId = ref("");
const selectedPermission = ref<Permission>("person.read");
const selectedField = ref<PersonField | "">("");
const selectedScope = ref<ScopeKind>("GLOBAL");
const selectedTarget = ref("");
const at = ref("");

function explain() {
  return props.run(async () => {
    explanation.value = await result(
      api.POST("/api/access/explain", {
        body: {
          personId: personId.value,
          permission: selectedPermission.value,
          field: selectedField.value || undefined,
          target: explainTarget(
            selectedScope.value,
            selectedTarget.value,
            props.eventGroups,
          ),
          targetPersonId: targetPersonId.value || undefined,
          at: at.value || undefined,
        },
      }),
    );
  });
}
</script>

<template>
  <section class="panel stack">
    <h2>{{ $t("access.explain") }}</h2>
    <form class="stack" @submit.prevent="explain">
      <div class="fields">
        <SearchSelect
          v-model="personId"
          :label="$t('access.person')"
          :choices="personChoices(people)"
          required
        />
        <SearchSelect
          v-model="selectedPermission"
          :label="$t('access.permission')"
          :choices="permissionChoices"
          @change="
            selectedField = '';
            targetPersonId = '';
          "
        />
        <label v-if="selectedPermission.startsWith('person.')" class="field"
          >{{ $t("access.field") }}
          <select v-model="selectedField">
            <option value="">{{ $t("common.none") }}</option>
            <option v-for="field in fields" :key="field" :value="field">
              {{ $t("person." + field) }}
            </option>
          </select></label
        >
        <SearchSelect
          v-if="selectedPermission.startsWith('person.')"
          v-model="targetPersonId"
          :label="$t('access.targetPerson')"
          :choices="[
            { id: '', name: $t('common.none') },
            ...personChoices(people),
          ]"
        />
        <label v-if="!targetPersonId" class="field"
          >{{ $t("access.scope") }}
          <select v-model="selectedScope" @change="selectedTarget = ''">
            <option v-for="scope in scopes" :key="scope" :value="scope">
              {{ $t("access." + scope) }}
            </option>
          </select></label
        >
        <SearchSelect
          v-if="!targetPersonId && selectedScope !== 'GLOBAL'"
          v-model="selectedTarget"
          :label="$t('access.target')"
          :choices="targets(selectedScope)"
          required
        />
        <label class="field"
          >{{ $t("group.asOf") }} <input v-model="at" type="date"
        /></label>
      </div>
      <FormActions :label="$t('access.analyze')" :busy="busy" />
    </form>
    <div v-if="explanation" class="stack">
      <div>
        <span class="pill" :class="{ DECLINED: !explanation.allowed }">{{
          $t(explanation.allowed ? "access.allowed" : "access.denied")
        }}</span>
        {{
          $t("access.strength", {
            level: explanation.level,
            required: explanation.requiredLevel,
          })
        }}
      </div>
      <ul v-if="explanation.sources.length">
        <li
          v-for="source in explanation.sources"
          :key="source.grantId + source.roleId"
        >
          {{ source.groupName }} · {{ source.roleName }} ·
          {{ source.bundleName ?? source.permission }} ·
          {{ $t("access." + source.scope.kind) }} · {{ source.level }}
          <small>{{ source.grantId }}</small>
        </li>
      </ul>
    </div>
  </section>
</template>

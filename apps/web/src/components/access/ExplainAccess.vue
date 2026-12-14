<script setup lang="ts">
import {
  type Permission,
  permissions,
  type ScopeKind,
  scopes,
} from "@gemeinde/contracts/access";
import { type PersonField, personFields } from "@gemeinde/contracts/people";
import { keysOf } from "@gemeinde/foundation";
import { ref } from "vue";
import { api, result } from "../../api";
import FormActions from "../FormActions.vue";
import type { AccessExplanation, EventGroup, Person } from "../../types";
import { explainTarget, permissionKeys, type TargetsOf } from "./access";

const props = defineProps<{
  people: Person[];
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
        <label class="field"
          >{{ $t("access.person") }}
          <select v-model="personId" required>
            <option value="">{{ $t("common.choose") }}</option>
            <option v-for="item in people" :key="item.id" :value="item.id">
              {{ item.firstName }} {{ item.lastName }}
            </option>
          </select></label
        >
        <label class="field"
          >{{ $t("access.permission") }}
          <select
            v-model="selectedPermission"
            @change="
              selectedField = '';
              targetPersonId = '';
            "
          >
            <option v-for="key in permissionKeys" :key="key" :value="key">
              {{ key }} · {{ permissions[key].description }}
            </option>
          </select></label
        >
        <label v-if="selectedPermission.startsWith('person.')" class="field"
          >{{ $t("access.field") }}
          <select v-model="selectedField">
            <option value="">{{ $t("common.none") }}</option>
            <option v-for="field in fields" :key="field" :value="field">
              {{ $t("person." + field) }}
            </option>
          </select></label
        >
        <label v-if="selectedPermission.startsWith('person.')" class="field"
          >{{ $t("access.targetPerson") }}
          <select v-model="targetPersonId">
            <option value="">{{ $t("common.none") }}</option>
            <option v-for="item in people" :key="item.id" :value="item.id">
              {{ item.firstName }} {{ item.lastName }}
            </option>
          </select></label
        >
        <label v-if="!targetPersonId" class="field"
          >{{ $t("access.scope") }}
          <select v-model="selectedScope" @change="selectedTarget = ''">
            <option v-for="scope in scopes" :key="scope" :value="scope">
              {{ $t("access." + scope) }}
            </option>
          </select></label
        >
        <label
          v-if="!targetPersonId && selectedScope !== 'GLOBAL'"
          class="field"
          >{{ $t("access.target") }}
          <select v-model="selectedTarget" required>
            <option value="">{{ $t("common.choose") }}</option>
            <option
              v-for="item in targets(selectedScope)"
              :key="item.id"
              :value="item.id"
            >
              {{ item.name }}
            </option>
          </select></label
        >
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

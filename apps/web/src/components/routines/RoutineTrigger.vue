<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import type { RoutineDraft } from "../../routine-draft";
import type { Routine, RoutineOptions } from "../../types";
import SearchSelect from "../SearchSelect.vue";

/** What starts a routine. */
const props = defineProps<{ options: RoutineOptions; routine?: Routine }>();
const draft = defineModel<RoutineDraft>({ required: true });
const { t } = useI18n();
const states = computed(() =>
  (["PENDING", "ACTIVE", "LEFT"] as const).map((id) => ({
    id,
    name: t("routines.states." + id),
  })),
);
/** What the routine had before may be archived by now but stays chosen. */
const statusChoices = (id?: string | null, name?: string | null) => {
  const { statuses } = props.options;
  const isMissing = id && name && !statuses.some((status) => status.id === id);
  return isMissing ? [{ id, name }, ...statuses] : statuses;
};
const statuses = computed(() => {
  const { trigger, fromStatus, toStatus } = props.routine ?? {};
  return {
    from: statusChoices(trigger?.from, fromStatus),
    to: statusChoices(trigger?.to, toStatus),
  };
});
</script>

<template>
  <label v-if="options.personStatus && options.groups.length" class="field"
    >{{ $t("routines.kind") }}
    <select v-model="draft.kind">
      <option value="MEMBERSHIP">{{ $t("routines.kinds.MEMBERSHIP") }}</option>
      <option value="PERSON_STATUS">
        {{ $t("routines.kinds.PERSON_STATUS") }}
      </option>
    </select>
  </label>
  <SearchSelect
    v-if="draft.kind === 'MEMBERSHIP'"
    v-model="draft.groupId"
    :label="$t('routines.group')"
    :choices="options.groups"
    required
  />
  <div v-if="draft.kind === 'MEMBERSHIP'" class="fields">
    <label class="field"
      >{{ $t("routines.from") }}
      <select v-model="draft.fromState">
        <option :value="null">{{ $t("routines.any") }}</option>
        <option v-for="{ id, name } in states" :key="id" :value="id">
          {{ name }}
        </option>
      </select>
    </label>
    <label class="field"
      >{{ $t("routines.to") }}
      <select v-model="draft.toState">
        <option v-for="{ id, name } in states" :key="id" :value="id">
          {{ name }}
        </option>
      </select>
    </label>
  </div>
  <div v-else class="fields">
    <label class="field"
      >{{ $t("routines.from") }}
      <select v-model="draft.fromStatus">
        <option :value="null">{{ $t("routines.any") }}</option>
        <option v-for="{ id, name } in statuses.from" :key="id" :value="id">
          {{ name }}
        </option>
      </select>
    </label>
    <label class="field"
      >{{ $t("routines.to") }}
      <select v-model="draft.toStatus" required>
        <option v-for="{ id, name } in statuses.to" :key="id" :value="id">
          {{ name }}
        </option>
      </select>
    </label>
  </div>
</template>

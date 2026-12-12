<script setup lang="ts">
import { computed } from "vue";
import type { AgendaItem, AgendaResult } from "../../types";
import AgendaSongEditor from "./AgendaSongEditor.vue";
import AgendaTasksEditor from "./AgendaTasksEditor.vue";
import {
  applyResponsibility,
  canRemovePoint,
  responsibilityValue,
  useAgenda,
} from "./agenda-plan";

const props = defineProps<{
  plan: AgendaResult;
  index: number;
  count: number;
  time?: string;
  busy: boolean;
}>();
const item = defineModel<AgendaItem>({ required: true });
const emit = defineEmits<{ move: [offset: number]; remove: []; choose: [] }>();
const { services, teams, teamsById, teamName } = useAgenda();
const responsibility = computed({
  get: () => responsibilityValue(item.value),
  set: (value: string) => {
    applyResponsibility(item.value, value);
  },
});
const removable = computed(() => canRemovePoint(item.value, props.plan));
</script>

<template>
  <section class="panel stack">
    <div class="toolbar">
      <h2>{{ index + 1 }} · {{ time }}</h2>
      <div v-if="plan.canEdit" class="actions">
        <q-btn
          outline
          no-caps
          :label="$t('agenda.up')"
          :disable="index === 0 || busy"
          @click="emit('move', -1)"
        />
        <q-btn
          outline
          no-caps
          :label="$t('agenda.down')"
          :disable="index === count - 1 || busy"
          @click="emit('move', 1)"
        />
        <q-btn
          flat
          no-caps
          :label="$t('agenda.removePoint')"
          :disable="busy || !removable"
          @click="emit('remove')"
        />
      </div>
    </div>
    <div v-if="plan.canEdit" class="fields">
      <label class="field"
        >{{ $t("agenda.point") }}
        <input v-model="item.title" required maxlength="150"
      /></label>
      <label class="field"
        >{{ $t("agenda.duration") }}
        <input
          v-model.number="item.duration"
          type="number"
          min="0"
          max="720"
          required
      /></label>
    </div>
    <p v-else>
      <strong>{{ item.title }}</strong> ·
      {{ $t("agenda.minutes", { minutes: item.duration }) }}
    </p>
    <label v-if="plan.canEdit" class="field"
      >{{ $t("agenda.notes") }}
      <textarea v-model="item.notes" rows="2" maxlength="10000" />
    </label>
    <p v-else-if="item.notes" class="agenda-notes">{{ item.notes }}</p>

    <label v-if="plan.canAssign" class="field">
      {{ $t("agenda.responsibility") }}
      <select v-model="responsibility">
        <option value="">{{ $t("agenda.open") }}</option>
        <optgroup v-if="services.length" :label="$t('agenda.services')">
          <option
            v-for="service in services"
            :key="service.id"
            :value="'service:' + service.id"
            :disabled="!service.selectable"
          >
            {{ service.name }} · {{ teamsById.get(service.teamId) }}
          </option>
        </optgroup>
        <optgroup v-if="teams.length" :label="$t('agenda.teams')">
          <option
            v-for="team in teams"
            :key="team.id"
            :value="'team:' + team.id"
            :disabled="!team.selectable"
          >
            {{ team.name }}
          </option>
        </optgroup>
      </select>
    </label>
    <p v-if="teamName(item)">
      <strong>{{ $t("agenda.responsibleTeam") }}</strong> ·
      {{ teamName(item) }}
    </p>
    <AgendaTasksEditor v-model="item" :can-assign="plan.canAssign" />
    <AgendaSongEditor
      v-model="item"
      :can-choose-songs="plan.canChooseSongs"
      @choose="emit('choose')"
    />
  </section>
</template>

<style scoped>
.agenda-notes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>

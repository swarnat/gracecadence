<script setup lang="ts">
import { agendaItemLimit } from "@gemeinde/contracts/agenda";
import { computed } from "vue";
import type { EventType } from "../types";
import { moveRow } from "./agenda/agenda-plan";

type Point = EventType["agendaTemplate"][number] & {
  key: string;
};
const props = defineProps<{
  title: string;
  addLabel: string;
  teams: { id: string; name: string; campus: { name: string } | null }[];
  editable: boolean;
  writable: boolean;
  ordered?: boolean;
}>();
const points = defineModel<Point[]>({ required: true });
const teamIds = computed(() => new Set(props.teams.map(({ id }) => id)));
function addAgendaPoint() {
  points.value.push({
    key: crypto.randomUUID(),
    title: "",
    duration: 5,
    teamId: null,
    notes: "",
  });
}
</script>

<template>
  <section class="panel stack" :aria-label="title">
    <h2>{{ title }}</h2>
    <div v-for="(point, index) in points" :key="point.key" class="stack">
      <div class="fields">
        <label class="field"
          >{{ $t("agenda.point") }}
          <input
            v-model="point.title"
            required
            maxlength="150"
            :disabled="!writable"
          />
        </label>
        <label class="field"
          >{{ $t("agenda.duration") }}
          <input
            v-model.number="point.duration"
            type="number"
            min="0"
            max="720"
            required
            :disabled="!writable"
          />
        </label>
        <label class="field"
          >{{ $t("agenda.presetTeam") }}
          <select v-model="point.teamId" :disabled="!writable">
            <option :value="null">{{ $t("agenda.open") }}</option>
            <option
              v-if="point.teamId && !teamIds.has(point.teamId)"
              :value="point.teamId"
              disabled
            >
              {{ $t("agenda.unavailableTeam") }}
            </option>
            <option v-for="team in teams" :key="team.id" :value="team.id">
              {{ team.name }}{{ team.campus ? " · " + team.campus.name : "" }}
            </option>
          </select>
        </label>
      </div>
      <label class="field"
        >{{ $t("agenda.notes") }}
        <textarea
          v-model="point.notes"
          rows="2"
          maxlength="10000"
          :disabled="!writable"
        />
      </label>
      <div v-if="editable" class="actions">
        <q-btn
          v-if="ordered"
          outline
          no-caps
          :label="$t('agenda.up')"
          :disable="!writable || index === 0"
          @click="moveRow(points, index, -1)"
        />
        <q-btn
          v-if="ordered"
          outline
          no-caps
          :label="$t('agenda.down')"
          :disable="!writable || index === points.length - 1"
          @click="moveRow(points, index, 1)"
        />
        <q-btn
          flat
          no-caps
          :label="$t('agenda.removePoint')"
          :disable="!writable"
          @click="points.splice(index, 1)"
        />
      </div>
    </div>
    <div v-if="editable">
      <q-btn
        outline
        no-caps
        :label="addLabel"
        :disable="!writable || points.length >= agendaItemLimit"
        @click="addAgendaPoint"
      />
    </div>
  </section>
</template>

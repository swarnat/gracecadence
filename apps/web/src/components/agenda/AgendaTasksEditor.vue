<script setup lang="ts">
import SearchSelect from "../SearchSelect.vue";
import { personChoices } from "../../option-search";
import type { AgendaItem } from "../../types";
import { useAgenda } from "./agenda-plan";

defineProps<{ canAssign: boolean }>();
const item = defineModel<AgendaItem>({ required: true });
const { people, teamName, assignee } = useAgenda();
const taskLimit = 20;
</script>

<template>
  <div v-if="canAssign || item.tasks.length" class="stack">
    <h3>{{ $t("agenda.tasks") }}</h3>
    <template v-for="(task, taskIndex) in item.tasks" :key="taskIndex">
      <div v-if="canAssign" class="fields">
        <label class="field"
          >{{ $t("agenda.task") }}
          <input v-model="task.title" required maxlength="150"
        /></label>
        <SearchSelect
          v-model="task.personId"
          :label="$t('agenda.person')"
          :choices="[
            { id: null, name: teamName(item) ?? $t('agenda.open') },
            ...personChoices(people),
          ]"
        />
        <q-btn
          flat
          no-caps
          :label="$t('agenda.removeTask')"
          @click="item.tasks.splice(taskIndex, 1)"
        />
      </div>
      <p v-else>{{ task.title }} · {{ assignee(task.personId, item) }}</p>
    </template>
    <div v-if="canAssign">
      <q-btn
        outline
        no-caps
        :label="$t('agenda.addTask')"
        :disable="item.tasks.length >= taskLimit"
        @click="item.tasks.push({ title: '', personId: null })"
      />
    </div>
  </div>
</template>

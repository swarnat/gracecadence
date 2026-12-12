<script setup lang="ts">
import { QItem, QItemLabel, QItemSection, QList, QMenu } from "quasar";
import { computed, ref } from "vue";
import type { AgendaResult } from "../../types";
import {
  blockRestriction,
  selectableTeams,
  useAgenda,
  type Preset,
} from "./agenda-plan";

const props = defineProps<{ plan: AgendaResult; disabled: boolean }>();
const emit = defineEmits<{ add: [point: Preset] }>();
const { teamsById } = useAgenda();
const open = ref(false);
const selectable = computed(() => selectableTeams(props.plan));
const restriction = (point: Preset) =>
  blockRestriction(point, props.plan.canAssign, selectable.value);

function add(point: Preset) {
  if (restriction(point)) return;
  emit("add", point);
  open.value = false;
}
</script>

<template>
  <q-btn outline color="primary" no-caps :disable="disabled">
    <span class="row items-center q-gutter-x-sm">
      <span aria-hidden="true">+</span
      ><span>{{ $t("agenda.insertBlock") }}</span>
    </span>
    <QMenu v-model="open">
      <QList>
        <QItem
          v-for="(point, index) in plan.blocks"
          :key="index"
          clickable
          :disable="!!restriction(point)"
          @click="add(point)"
        >
          <QItemSection>
            <QItemLabel>{{ point.title }}</QItemLabel>
            <QItemLabel caption>
              {{ $t("agenda.minutes", { minutes: point.duration })
              }}{{
                point.teamId && teamsById.get(point.teamId)
                  ? " · " + teamsById.get(point.teamId)
                  : ""
              }}
            </QItemLabel>
            <QItemLabel v-if="restriction(point)" caption>{{
              $t(restriction(point))
            }}</QItemLabel>
          </QItemSection>
        </QItem>
      </QList>
    </QMenu>
  </q-btn>
</template>

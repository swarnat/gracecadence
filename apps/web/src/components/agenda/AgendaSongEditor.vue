<script setup lang="ts">
import { arrangementInput } from "@gemeinde/contracts/songs";
import type { AgendaItem } from "../../types";
import { selectArrangement, songArrangements, useAgenda } from "./agenda-plan";

defineProps<{ canChooseSongs: boolean }>();
const item = defineModel<AgendaItem>({ required: true });
const emit = defineEmits<{ choose: [] }>();
const { arrangements, arrangementById, songTitles, songInfo } = useAgenda();
const musicKeys: readonly string[] = arrangementInput.shape.defaultKey.options;

function changeArrangement(event: Event) {
  const song = item.value.song;
  if (!song || !(event.target instanceof HTMLSelectElement)) return;
  const id = event.target.value;
  selectArrangement(song, arrangementById.value.get(id), id);
}
</script>

<template>
  <div v-if="canChooseSongs || item.song" class="stack">
    <h3>{{ $t("agenda.song") }}</h3>
    <p v-if="item.song">{{ songTitles[item.song.id] }}</p>
    <div v-if="canChooseSongs" class="actions">
      <q-btn
        outline
        no-caps
        :label="$t('agenda.chooseSong')"
        @click="emit('choose')"
      />
      <q-btn
        v-if="item.song"
        flat
        no-caps
        :label="$t('agenda.removeSong')"
        @click="item.song = null"
      />
    </div>
    <div v-if="item.song && canChooseSongs" class="fields">
      <label class="field"
        >{{ $t("agenda.arrangement") }}
        <select
          :value="item.song.arrangementId ?? ''"
          @change="changeArrangement"
        >
          <option value="">
            {{
              item.song.arrangement
                ? $t("arrangements.legacy") + " · " + item.song.arrangement
                : $t("arrangements.noArrangement")
            }}
          </option>
          <option
            v-for="entry in songArrangements(arrangements, item.song)"
            :key="entry.id"
            :value="entry.id"
            :disabled="!!entry.archivedAt"
          >
            {{ entry.name
            }}{{ entry.archivedAt ? " · " + $t("common.archived") : "" }}
          </option>
        </select>
      </label>
      <label class="field"
        >{{ $t("arrangements.key") }}
        <select v-model="item.song.key">
          <option value="">{{ $t("arrangements.noKey") }}</option>
          <option
            v-if="item.song.key && !musicKeys.includes(item.song.key)"
            :value="item.song.key"
          >
            {{ $t("arrangements.legacy") }} · {{ item.song.key }}
          </option>
          <option v-for="key in musicKeys" :key="key">{{ key }}</option>
        </select>
      </label>
    </div>
    <p v-else-if="item.song">{{ songInfo(item.song) }}</p>
  </div>
</template>

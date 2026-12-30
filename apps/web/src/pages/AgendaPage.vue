<script setup lang="ts">
import { agendaItemLimit, agendaTimeline } from "@gemeinde/contracts/agenda";
import { arrangementSongBeamerFileName } from "@gemeinde/contracts/songs";
import { computed, ref, shallowRef } from "vue";
import { useRoute } from "vue-router";
import { api, result, saveDownload } from "../api";
import { berlinTime, dateTime } from "../date";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";
import FormActions from "../components/FormActions.vue";
import SongLyrics from "../components/SongLyrics.vue";
import AgendaBlockMenu from "../components/agenda/AgendaBlockMenu.vue";
import AgendaItemEditor from "../components/agenda/AgendaItemEditor.vue";
import AgendaItemView from "../components/agenda/AgendaItemView.vue";
import SongPickerDialog from "../components/agenda/SongPickerDialog.vue";
import {
  draftPoint,
  emptyPoint,
  mergeById,
  moveRow,
  provideAgenda,
  selectableTeams,
  templateBlocker,
  timelineDurations,
  type Preset,
} from "../components/agenda/agenda-plan";
import { useSession } from "../session";
import { useTask } from "../task";
import type {
  AgendaItem,
  AgendaResult,
  SongDetail,
  SongSummary,
} from "../types";

const id = String(useRoute().params.id);
const params = { path: { id } };
const session = useSession();
const plan = shallowRef<AgendaResult>();
const draft = ref<AgendaItem[]>();
const people = ref<AgendaResult["people"]>([]);
const songTitles = ref<Record<string, string>>({});
const arrangements = ref<AgendaResult["arrangements"]>([]);
provideAgenda({ plan, people, arrangements, songTitles });
const songPoint = ref<AgendaItem>();
const showingSong = ref<SongDetail>();
const { run, busy, error, notice } = useTask();
const canChange = computed(
  () =>
    !session.readOnly &&
    (plan.value?.canEdit ||
      plan.value?.canAssign ||
      plan.value?.canChooseSongs),
);
const items = computed(() => draft.value ?? plan.value?.items ?? []);
const times = computed(() =>
  plan.value
    ? agendaTimeline(plan.value.event.startsAt, timelineDurations(items.value))
    : [],
);
const startTime = (index: number) => {
  const slot = times.value[index];
  return slot && berlinTime(slot.startsAt);
};
const end = computed(() => times.value.at(-1)?.endsAt);
const blocker = computed(() =>
  plan.value ? templateBlocker(plan.value, selectableTeams(plan.value)) : "",
);
const canApplyTemplate = computed(
  () =>
    !!plan.value?.canEdit &&
    !!plan.value.template.length &&
    !draft.value?.length &&
    !plan.value.items.length,
);

function usePlan(data: AgendaResult) {
  plan.value = data;
  people.value = data.people;
  arrangements.value = data.arrangements;
  songTitles.value = Object.fromEntries(
    data.songs.map((song) => [song.id, song.title]),
  );
}

function load() {
  return run(async () => {
    usePlan(await result(api.GET("/api/events/{id}/agenda", { params })));
    draft.value = undefined;
  });
}
void load();

function edit() {
  return run(async () => {
    const current = plan.value;
    if (!current) return;
    if (current.canAssign && session.has("person.read"))
      people.value = mergeById(
        current.people,
        await result(api.GET("/api/people/names")),
      );
    draft.value = structuredClone(current.items);
  });
}

function addBlock(point: Preset) {
  const rows = draft.value;
  if (!plan.value?.canEdit || !rows || rows.length >= agendaItemLimit) return;
  rows.push(draftPoint(point));
}

function applyTemplate() {
  if (!canApplyTemplate.value || blocker.value || !plan.value) return;
  draft.value = plan.value.template.map(draftPoint);
}

function save() {
  return run(async () => {
    if (!plan.value || !draft.value) return;
    const body = { revision: plan.value.revision, items: draft.value };
    usePlan(
      await result(api.PATCH("/api/events/{id}/agenda", { params, body })),
    );
    draft.value = undefined;
  }, "common.saved");
}

const choosingSong = computed({
  get: () => !!songPoint.value,
  set: (open) => {
    if (!open) songPoint.value = undefined;
  },
});

function selectSong(song: SongSummary, active: AgendaResult["arrangements"]) {
  const point = songPoint.value;
  if (!point) return;
  arrangements.value = mergeById(arrangements.value, active);
  if (point.song?.id !== song.id)
    point.song = { id: song.id, arrangement: "", key: "" };
  songTitles.value[song.id] = song.title;
  songPoint.value = undefined;
}

function showSong(songId: string) {
  return run(async () => {
    showingSong.value = await result(
      api.GET("/api/events/{id}/agenda/songs/{songId}", {
        params: { path: { id, songId } },
      }),
    );
  });
}

function downloadArrangement(arrangementId: string) {
  return run(async () => {
    const file = await result(
      api.GET(
        "/api/events/{id}/agenda/arrangements/{arrangementId}/songbeamer.sng",
        { params: { path: { id, arrangementId } }, parseAs: "blob" },
      ),
    );
    saveDownload(file, arrangementSongBeamerFileName(arrangementId));
  });
}

function print() {
  window.print();
}
</script>

<template>
  <PageHeading :title="$t('agenda.title')" :summary="plan?.event.title" detail>
    <template #breadcrumb>
      <RouterLink :to="'/events/' + id">{{ $t("agenda.event") }}</RouterLink>
    </template>
    <q-btn
      v-if="plan && !draft"
      flat
      no-caps
      :label="$t('common.print')"
      @click="print"
    />
    <a
      v-if="plan && !draft && !session.readOnly && plan.songs.length"
      :href="'/api/events/' + id + '/agenda/songbeamer.col'"
      class="gp-btn gp-btn--outline"
      >{{ $t("arrangements.export") }}</a
    >
    <q-btn
      v-if="canChange && !draft"
      color="primary"
      no-caps
      :label="$t('agenda.edit')"
      :disable="busy"
      @click="edit"
    />
  </PageHeading>
  <div class="stack">
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <div v-if="plan" class="panel stack">
      <p>
        {{ dateTime(plan.event.startsAt) }} · {{ plan.event.venue }} ·
        {{ plan.event.group }}
      </p>
      <p
        v-if="end"
        :class="{
          'notice agenda-warning':
            +new Date(end) > +new Date(plan.event.endsAt),
        }"
      >
        {{
          $t("agenda.planEnd", {
            planEnd: dateTime(end),
            eventEnd: dateTime(plan.event.endsAt),
          })
        }}
      </p>
      <p v-if="!items.length" class="muted">{{ $t("agenda.empty") }}</p>
    </div>

    <form v-if="draft && plan" class="stack" @submit.prevent="save">
      <div v-if="canApplyTemplate" class="panel stack">
        <p v-if="blocker" class="notice">{{ $t(blocker) }}</p>
        <div>
          <q-btn
            outline
            no-caps
            :label="$t('agenda.applyTemplate')"
            :disable="busy || !!blocker"
            @click="applyTemplate"
          />
        </div>
      </div>
      <AgendaItemEditor
        v-for="(item, index) in draft"
        :key="item.id"
        :model-value="item"
        :plan="plan"
        :index="index"
        :count="draft.length"
        :time="startTime(index)"
        :busy="busy"
        @move="(offset) => draft && moveRow(draft, index, offset)"
        @remove="draft.splice(index, 1)"
        @choose="songPoint = item"
      />
      <FormActions
        class="no-print"
        :label="$t('agenda.save')"
        :busy="busy"
        cancelable
        @cancel="draft = undefined"
      >
        <q-btn
          v-if="plan.canEdit"
          outline
          color="primary"
          no-caps
          :label="$t('agenda.addPoint')"
          :disable="draft.length >= agendaItemLimit"
          @click="draft.push(emptyPoint())"
        />
        <AgendaBlockMenu
          v-if="plan.canEdit && plan.blocks.length"
          :plan="plan"
          :disabled="busy || draft.length >= agendaItemLimit"
          @add="addBlock"
        />
        <q-btn
          v-if="error"
          flat
          no-caps
          :label="$t('agenda.reload')"
          :disable="busy"
          @click="load"
        />
      </FormActions>
    </form>

    <ol v-else-if="items.length" class="stack agenda-list">
      <AgendaItemView
        v-for="(item, index) in items"
        :key="item.id"
        :event-id="id"
        :item="item"
        :time="startTime(index)"
        :busy="busy"
        @download="downloadArrangement"
        @lyrics="showSong"
      />
    </ol>
  </div>

  <SongPickerDialog
    v-model="choosingSong"
    :event-id="id"
    @select="selectSong"
  />
  <q-dialog
    :model-value="!!showingSong"
    @update:model-value="showingSong = undefined"
  >
    <q-card v-if="showingSong" class="dialog-panel stack">
      <h2>{{ showingSong.title }}</h2>
      <p v-if="showingSong.author || showingSong.melody" class="muted">
        {{
          [showingSong.author, showingSong.melody].filter(Boolean).join(" · ")
        }}
      </p>
      <SongLyrics :sections="showingSong.sections" />
      <q-btn
        flat
        no-caps
        :label="$t('common.close')"
        @click="showingSong = undefined"
      />
    </q-card>
  </q-dialog>
</template>

<style scoped>
.agenda-list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.agenda-list .panel + .panel {
  margin-top: 0;
}
.agenda-warning {
  background: var(--warning-soft);
  color: var(--warning);
}
@media print {
  .agenda-list .panel {
    break-inside: avoid;
  }
}
</style>

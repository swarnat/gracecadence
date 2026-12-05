<script setup lang="ts">
import { QItem, QItemLabel, QItemSection, QList, QMenu } from "quasar";
import { computed, ref, shallowRef } from "vue";
import { useRoute } from "vue-router";
import {
  agendaItemLimit,
  agendaTimeline,
  arrangementSongBeamerFileName,
  dto,
} from "@gemeinde/shared";
import type { z } from "zod";
import { api, result, saveDownload } from "../api";
import { berlinTime, dateTime } from "../date";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";
import SongLyrics from "../components/SongLyrics.vue";
import { useSession } from "../session";
import { useTask } from "../task";

type Plan = z.infer<typeof dto.agendaResult>;
type Item = z.infer<typeof dto.agendaItem>;
type Song = z.infer<typeof dto.songSummary>;
const id = String(useRoute().params.id);
const params = { path: { id } };
const musicKeys: readonly string[] =
  dto.arrangementInput.shape.defaultKey.options;
const session = useSession();
const plan = shallowRef<Plan>();
const draft = ref<Item[]>();
const people = ref<Plan["people"]>([]);
const songTitles = ref<Record<string, string>>({});
const arrangements = ref<Plan["arrangements"]>([]);
const arrangementById = computed(
  () => new Map(arrangements.value.map((row) => [row.id, row])),
);
const songPoint = ref<Item>();
const songSearch = ref("");
const matches = ref<Song[]>([]);
const showingSong = ref<z.infer<typeof dto.songDetail>>();
const { run, busy, error, notice } = useTask();
const { run: runSong, busy: songBusy, error: songError } = useTask();
const canChange = computed(
  () =>
    !session.actor?.simulation &&
    (plan.value?.canEdit ||
      plan.value?.canAssign ||
      plan.value?.canChooseSongs),
);
const items = computed(() => draft.value ?? plan.value?.items ?? []);
const times = computed(() =>
  plan.value
    ? agendaTimeline(
        plan.value.event.startsAt,
        items.value.map(({ duration }) => ({
          duration: Math.min(720, Math.max(0, duration || 0)),
        })),
      )
    : [],
);
const end = computed(() => times.value.at(-1)?.endsAt);
const peopleById = computed(
  () =>
    new Map(
      people.value.map((person) => [
        person.id,
        person.firstName + " " + person.lastName,
      ]),
    ),
);

const teams = computed(() => plan.value?.teams ?? []);
const services = computed(() => plan.value?.services ?? []);
const teamsById = computed(
  () => new Map(teams.value.map((team) => [team.id, team.name])),
);
const servicesById = computed(
  () => new Map(services.value.map((service) => [service.id, service])),
);

function teamName(item: Item) {
  const id = item.serviceId
    ? servicesById.value.get(item.serviceId)?.teamId
    : item.teamId;
  return id ? teamsById.value.get(id) : undefined;
}

function responsibilityValue(item: Item) {
  return item.serviceId
    ? "service:" + item.serviceId
    : item.teamId
      ? "team:" + item.teamId
      : "";
}

function changeResponsibility(item: Item, event: Event) {
  const [kind, id] = (event.target as HTMLSelectElement).value.split(":");
  item.serviceId = kind === "service" ? id : null;
  item.teamId = kind === "team" ? id : null;
}

function usePlan(data: Plan) {
  plan.value = data;
  people.value = data.people;
  arrangements.value = data.arrangements;
  songTitles.value = Object.fromEntries(
    data.songs.map(({ id, title }) => [id, title]),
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
    if (current.canAssign && session.has("person.read")) {
      const visible = await result(api.GET("/api/people"));
      people.value = [
        ...new Map(
          [...current.people, ...visible].map((person) => [person.id, person]),
        ).values(),
      ];
    }
    draft.value = structuredClone(current.items);
  });
}

type Preset = Plan["blocks"][number];
const choosingBlock = ref(false);
const selectableTeamIds = computed(
  () =>
    new Set(
      teams.value.filter(({ selectable }) => selectable).map(({ id }) => id),
    ),
);

function blockRestriction(point: Preset) {
  if (!point.teamId) return "";
  if (!plan.value?.canAssign)
    return "Aufgaben im Ablauf zuweisen ist erforderlich.";
  if (!selectableTeamIds.value.has(point.teamId))
    return "Team am Standort nicht verfügbar.";
  return "";
}

const templateBlocker = computed(() => {
  const current = plan.value;
  if (!current?.template.some(({ teamId }) => teamId)) return "";
  if (!current.canAssign)
    return "Für diese Vorlage brauchst du das Recht „Aufgaben im Ablauf zuweisen“.";
  return current.template.some(blockRestriction)
    ? "Mindestens ein Team aus der Vorlage ist für diesen Standort nicht verfügbar."
    : "";
});

function draftPoint(point: Preset): Item {
  return { ...point, id: crypto.randomUUID(), tasks: [], song: null };
}

function addBlock(point: Preset) {
  const rows = draft.value;
  if (
    !plan.value?.canEdit ||
    !rows ||
    rows.length >= agendaItemLimit ||
    blockRestriction(point)
  )
    return;
  rows.push(draftPoint(point));
  choosingBlock.value = false;
}

function applyTemplate() {
  const current = plan.value;
  if (
    !current?.canEdit ||
    !draft.value ||
    draft.value.length ||
    current.items.length ||
    templateBlocker.value
  )
    return;
  draft.value = current.template.map(draftPoint);
}

function add() {
  draft.value?.push({
    id: crypto.randomUUID(),
    title: "",
    duration: 5,
    notes: "",
    tasks: [],
    song: null,
  });
}

function move(index: number, offset: number) {
  const rows = draft.value;
  if (!rows?.[index] || !rows[index + offset]) return;
  const [item] = rows.splice(index, 1);
  if (item) rows.splice(index + offset, 0, item);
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

function findSongs() {
  return runSong(async () => {
    const resultPage = await result(
      api.GET("/api/events/{id}/agenda/songs", {
        params: { ...params, query: { q: songSearch.value } },
      }),
    );
    matches.value = resultPage.items;
  });
}

function choose(item: Item) {
  songSearch.value = "";
  matches.value = [];
  songPoint.value = item;
  void findSongs();
}

function selectSong(song: Song) {
  const point = songPoint.value;
  if (!point) return;
  return runSong(async () => {
    const active = await result(
      api.GET("/api/events/{id}/agenda/songs/{songId}/arrangements", {
        params: { path: { id, songId: song.id } },
      }),
    );
    arrangements.value = [
      ...new Map(
        [...arrangements.value, ...active].map((row) => [row.id, row]),
      ).values(),
    ];
    if (point.song?.id !== song.id)
      point.song = { id: song.id, arrangement: "", key: "" };
    songTitles.value[song.id] = song.title;
    songPoint.value = undefined;
  });
}
function setArrangement(
  song: NonNullable<Item["song"]>,
  arrangementId: string,
) {
  const arrangement = arrangementById.value.get(arrangementId);
  if (!arrangement && !arrangementId && !song.arrangementId) return;
  song.arrangement = "";
  song.arrangementId = arrangement?.id ?? null;
  song.key = arrangement?.defaultKey ?? "";
}
function songInfo(song: NonNullable<Item["song"]>) {
  const selected = arrangementById.value.get(song.arrangementId ?? "");
  return [selected?.name ?? song.arrangement, song.key || selected?.defaultKey]
    .filter(Boolean)
    .join(" · ");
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
        {
          params: { path: { id, arrangementId } },
          parseAs: "blob",
        },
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
  <PageHeading title="Ablaufplan" :summary="plan?.event.title" detail>
    <template #breadcrumb>
      <RouterLink :to="'/events/' + id">Veranstaltung</RouterLink>
    </template>
    <q-btn v-if="plan && !draft" flat no-caps label="Drucken" @click="print" />
    <a
      v-if="plan && !draft && !session.actor?.simulation && plan.songs.length"
      :href="'/api/events/' + id + '/agenda/songbeamer.col'"
      class="gp-btn gp-btn--outline"
      >{{ $t("arrangements.export") }}</a
    >
    <q-btn
      v-if="canChange && !draft"
      color="primary"
      no-caps
      label="Ablauf bearbeiten"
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
        Ende laut Ablauf {{ dateTime(end) }} · Terminende
        {{ dateTime(plan.event.endsAt) }}
      </p>
      <p v-if="!items.length" class="muted">
        Der Ablaufplan enthält noch keine Programmpunkte.
      </p>
    </div>

    <form v-if="draft && plan" class="stack" @submit.prevent="save">
      <div
        v-if="
          plan.canEdit &&
          plan.template.length &&
          !draft.length &&
          !plan.items.length
        "
        class="panel stack"
      >
        <p v-if="templateBlocker" class="notice">{{ templateBlocker }}</p>
        <div>
          <q-btn
            outline
            no-caps
            label="Vorlage übernehmen"
            :disable="busy || !!templateBlocker"
            @click="applyTemplate"
          />
        </div>
      </div>
      <section
        v-for="(item, index) in draft"
        :key="item.id"
        class="panel stack"
      >
        <div class="toolbar">
          <h2>
            {{ index + 1 }} ·
            {{ times[index] && berlinTime(times[index].startsAt) }}
          </h2>
          <div v-if="plan.canEdit" class="actions">
            <q-btn
              outline
              no-caps
              label="Nach oben"
              :disable="index === 0 || busy"
              @click="move(index, -1)"
            />
            <q-btn
              outline
              no-caps
              label="Nach unten"
              :disable="index === draft.length - 1 || busy"
              @click="move(index, 1)"
            />
            <q-btn
              flat
              no-caps
              label="Punkt entfernen"
              :disable="
                busy ||
                ((!!item.tasks.length || !!item.serviceId || !!item.teamId) &&
                  !plan.canAssign) ||
                (!!item.song && !plan.canChooseSongs)
              "
              @click="draft.splice(index, 1)"
            />
          </div>
        </div>
        <div v-if="plan.canEdit" class="fields">
          <label class="field"
            >Programmpunkt <input v-model="item.title" required maxlength="150"
          /></label>
          <label class="field"
            >Dauer in Minuten
            <input
              v-model.number="item.duration"
              type="number"
              min="0"
              max="720"
              required
          /></label>
        </div>
        <p v-else>
          <strong>{{ item.title }}</strong> · {{ item.duration }} Min.
        </p>
        <label v-if="plan.canEdit" class="field"
          >Hinweise <textarea v-model="item.notes" rows="2" maxlength="10000" />
        </label>
        <p v-else-if="item.notes" class="agenda-notes">{{ item.notes }}</p>

        <label v-if="plan.canAssign" class="field">
          Verantwortung
          <select
            :value="responsibilityValue(item)"
            @change="changeResponsibility(item, $event)"
          >
            <option value="">Offen</option>
            <optgroup v-if="services.length" label="Dienste">
              <option
                v-for="service in services"
                :key="service.id"
                :value="'service:' + service.id"
                :disabled="!service.selectable"
              >
                {{ service.name }} · {{ teamsById.get(service.teamId) }}
              </option>
            </optgroup>
            <optgroup v-if="teams.length" label="Teams">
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
          <strong>Verantwortliches Team</strong> · {{ teamName(item) }}
        </p>
        <div v-if="plan.canAssign || item.tasks.length" class="stack">
          <h3>Aufgaben</h3>
          <template v-for="(task, taskIndex) in item.tasks" :key="taskIndex">
            <div v-if="plan.canAssign" class="fields">
              <label class="field"
                >Aufgabe <input v-model="task.title" required maxlength="150"
              /></label>
              <label class="field">
                Person (optional)
                <select v-model="task.personId">
                  <option :value="null">{{ teamName(item) ?? "Offen" }}</option>
                  <option
                    v-for="person in people"
                    :key="person.id"
                    :value="person.id"
                  >
                    {{ peopleById.get(person.id) }}
                  </option>
                </select>
              </label>
              <q-btn
                flat
                no-caps
                label="Aufgabe entfernen"
                @click="item.tasks.splice(taskIndex, 1)"
              />
            </div>
            <p v-else>
              {{ task.title }} ·
              {{
                peopleById.get(task.personId ?? "") ?? teamName(item) ?? "Offen"
              }}
            </p>
          </template>
          <div v-if="plan.canAssign">
            <q-btn
              outline
              no-caps
              label="Aufgabe hinzufügen"
              :disable="item.tasks.length >= 20"
              @click="item.tasks.push({ title: '', personId: null })"
            />
          </div>
        </div>

        <div v-if="plan.canChooseSongs || item.song" class="stack">
          <h3>Lied</h3>
          <p v-if="item.song">{{ songTitles[item.song.id] }}</p>
          <div v-if="plan.canChooseSongs" class="actions">
            <q-btn
              outline
              no-caps
              label="Lied auswählen"
              @click="choose(item)"
            />
            <q-btn
              v-if="item.song"
              flat
              no-caps
              label="Lied entfernen"
              @click="item.song = null"
            />
          </div>
          <div v-if="item.song && plan.canChooseSongs" class="fields">
            <label class="field"
              >Arrangement
              <select
                :value="item.song.arrangementId ?? ''"
                @change="
                  setArrangement(
                    item.song,
                    ($event.target as HTMLSelectElement).value,
                  )
                "
              >
                <option value="">
                  {{
                    item.song.arrangement
                      ? $t("arrangements.legacy") +
                        " · " +
                        item.song.arrangement
                      : $t("arrangements.noArrangement")
                  }}
                </option>
                <option
                  v-for="entry in arrangements.filter(
                    (row) =>
                      row.songId === item.song?.id &&
                      (!row.archivedAt || row.id === item.song?.arrangementId),
                  )"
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
          <p v-else-if="item.song">
            {{ songInfo(item.song) }}
          </p>
        </div>
      </section>
      <div class="actions no-print">
        <q-btn
          v-if="plan.canEdit"
          outline
          color="primary"
          no-caps
          label="Programmpunkt hinzufügen"
          :disable="draft.length >= agendaItemLimit"
          @click="add"
        />
        <q-btn
          v-if="plan.canEdit && plan.blocks.length"
          outline
          color="primary"
          no-caps
          :disable="busy || draft.length >= agendaItemLimit"
        >
          <span class="row items-center q-gutter-x-sm">
            <span aria-hidden="true">+</span
            ><span>Standardbaustein einfügen</span>
          </span>
          <QMenu v-model="choosingBlock">
            <QList>
              <QItem
                v-for="(point, index) in plan.blocks"
                :key="index"
                clickable
                :disable="!!blockRestriction(point)"
                @click="addBlock(point)"
              >
                <QItemSection>
                  <QItemLabel>{{ point.title }}</QItemLabel>
                  <QItemLabel caption>
                    {{ point.duration }} Min.{{
                      point.teamId && teamsById.get(point.teamId)
                        ? " · " + teamsById.get(point.teamId)
                        : ""
                    }}
                  </QItemLabel>
                  <QItemLabel v-if="blockRestriction(point)" caption>{{
                    blockRestriction(point)
                  }}</QItemLabel>
                </QItemSection>
              </QItem>
            </QList>
          </QMenu>
        </q-btn>
        <q-btn
          type="submit"
          color="primary"
          no-caps
          label="Ablauf speichern"
          :disable="busy"
        />
        <q-btn
          flat
          no-caps
          label="Abbrechen"
          :disable="busy"
          @click="draft = undefined"
        />
        <q-btn
          v-if="error"
          flat
          no-caps
          label="Plan neu laden"
          :disable="busy"
          @click="load"
        />
      </div>
    </form>

    <ol v-else-if="items.length" class="stack agenda-list">
      <li v-for="(item, index) in items" :key="item.id" class="panel stack">
        <div class="toolbar">
          <h2>
            {{ times[index] && berlinTime(times[index].startsAt) }} ·
            {{ item.title }}
          </h2>
          <span class="muted">{{ item.duration }} Min.</span>
        </div>
        <p v-if="teamName(item)">
          <strong>Verantwortliches Team</strong> · {{ teamName(item) }}
          <span v-if="item.serviceId">
            · {{ servicesById.get(item.serviceId)?.name }}</span
          >
        </p>
        <p v-if="item.notes" class="agenda-notes">{{ item.notes }}</p>
        <ul v-if="item.tasks.length">
          <li v-for="(task, taskIndex) in item.tasks" :key="taskIndex">
            {{ task.title }} ·
            {{
              peopleById.get(task.personId ?? "") ?? teamName(item) ?? "Offen"
            }}
          </li>
        </ul>
        <div v-if="item.song" class="actions">
          <strong>{{ songTitles[item.song.id] }}</strong>
          <span>{{ songInfo(item.song) }}</span>
          <span
            v-if="item.song.arrangement && !item.song.arrangementId"
            class="small muted"
            >{{ $t("arrangements.legacy") }}</span
          >
          <a
            v-if="
              !session.actor?.simulation &&
              item.song.arrangementId &&
              arrangementById.get(item.song.arrangementId)?.hasScore
            "
            :href="
              '/api/events/' +
              id +
              '/agenda/arrangements/' +
              item.song.arrangementId +
              '/score'
            "
            >{{ $t("arrangements.download") }}</a
          >
          <q-btn
            v-if="
              item.song.arrangementId &&
              arrangementById.has(item.song.arrangementId)
            "
            flat
            no-caps
            color="primary"
            :label="$t('arrangements.downloadSongBeamer')"
            :disable="busy"
            @click="downloadArrangement(item.song.arrangementId)"
          />
          <q-btn
            flat
            no-caps
            label="Liedtext ansehen"
            @click="showSong(item.song.id)"
          />
        </div>
      </li>
    </ol>
  </div>

  <q-dialog v-model="choosingSong">
    <q-card class="dialog-panel stack">
      <h2>Lied auswählen</h2>
      <form class="stack" @submit.prevent="findSongs">
        <label class="field"
          >Titel, Autor, Melodie oder Liedtext
          <input v-model="songSearch" type="search" maxlength="150"
        /></label>
        <div class="actions">
          <q-btn
            type="submit"
            color="primary"
            no-caps
            label="Suchen"
            :disable="songBusy"
          />
        </div>
      </form>
      <Feedback :error="songError" :busy="songBusy" />
      <p v-if="!songBusy && !matches.length" class="muted">
        Keine Lieder gefunden.
      </p>
      <ul v-else class="stack">
        <li v-for="song in matches" :key="song.id">
          <q-btn flat no-caps :label="song.title" @click="selectSong(song)" />
        </li>
      </ul>
      <q-btn flat no-caps label="Schließen" @click="songPoint = undefined" />
    </q-card>
  </q-dialog>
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
      <q-btn flat no-caps label="Schließen" @click="showingSong = undefined" />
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
.agenda-list ul {
  margin: 0;
}
.agenda-notes {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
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

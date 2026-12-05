<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { ApiError, api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import AbsencePanel from "../components/AbsencePanel.vue";
import CalendarFeeds from "../components/CalendarFeeds.vue";
import PreferencesPanel from "../components/PreferencesPanel.vue";
import PageHeading from "../components/PageHeading.vue";
import { berlinTime, dateTime } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";

type Service = z.infer<typeof dto.personalService>;
const route = useRoute();
const router = useRouter();
const session = useSession();
const publicResponse = route.meta.response === true;
const token = publicResponse
  ? (new URLSearchParams(location.hash.slice(1)).get("token") ?? "")
  : "";
const entries = ref<Service[]>([]);
const tasks = ref<z.infer<typeof dto.personalAgendaTask>[]>([]);
const swaps = ref<z.infer<typeof dto.swapView>[]>([]);
const offering = ref<Service>();
const replacement = ref<string | null>(null);
const replacements = ref<z.infer<typeof dto.personLabel>[]>([]);
const { run, error, busy, notice } = useTask();
let stream: EventSource | undefined;
let timer: ReturnType<typeof setInterval> | undefined;

async function load() {
  try {
    if (publicResponse) {
      entries.value = [
        await result(
          api.POST("/api/service-link/preview", { body: { token } }),
        ),
      ];
    } else {
      [entries.value, tasks.value, swaps.value] = await Promise.all([
        result(api.GET("/api/my-services")),
        result(api.GET("/api/my-agenda-tasks")),
        session.has("service.swap")
          ? result(api.GET("/api/my-services/swaps"))
          : [],
      ]);
    }
  } catch (error) {
    if (!publicResponse && error instanceof ApiError && error.status === 401) {
      entries.value = [];
      tasks.value = [];
      stream?.close();
      clearInterval(timer);
      session.clear();
      await router.replace({
        path: "/anmelden",
        query: { weiter: route.fullPath },
      });
      return;
    }
    throw error;
  }
}
function openSwap(entry: Service) {
  return run(async () => {
    replacements.value = await result(
      api.GET("/api/positions/{id}/swap-candidates", {
        params: { path: { id: entry.positionId } },
      }),
    );
    replacement.value = null;
    offering.value = entry;
  });
}
function proposeSwap() {
  return run(async () => {
    if (!offering.value) return;
    await result(
      api.POST("/api/positions/{id}/swaps", {
        params: { path: { id: offering.value.positionId } },
        body: { personId: replacement.value },
      }),
    );
    offering.value = undefined;
    await load();
  }, "common.saved");
}
function respondSwap(id: string, answer: "ACCEPTED" | "DECLINED") {
  return run(async () => {
    await result(
      api.POST("/api/service-swaps/{id}/respond", {
        params: { path: { id } },
        body: { answer },
      }),
    );
    await load();
  }, "service.answered");
}
// Background updates must not interrupt with errors, but the page tells
// that it may show an old state until the next successful update.
const stale = ref(false);
function update() {
  void load().then(
    () => (stale.value = false),
    () => (stale.value = true),
  );
}
function refresh() {
  if (!busy.value && !publicResponse)
    void run(async () => {
      await load();
      stale.value = false;
    });
}
onMounted(() => {
  void run(load);
  if (!publicResponse) {
    if (!session.actor?.simulation) {
      stream = new EventSource("/api/my-services/updates");
      stream.onmessage = update;
    }
    window.addEventListener("focus", refresh);
    timer = setInterval(() => {
      if (!document.hidden && !busy.value) update();
    }, 15000);
  }
});
onUnmounted(() => {
  window.removeEventListener("focus", refresh);
  clearInterval(timer);
  stream?.close();
});

function answer(id: string, status: "ACCEPTED" | "DECLINED") {
  return run(async () => {
    if (publicResponse) {
      const updated = await result(
        api.POST("/api/service-link/answer", {
          body: { token, answer: status },
        }),
      );
      entries.value = [updated];
      history.replaceState(history.state, "", route.path);
    } else {
      await result(
        api.POST("/api/my-services/{id}/answer", {
          params: { path: { id } },
          body: { answer: status },
        }),
      );
      await load();
    }
  }, "service.answered");
}
</script>

<template>
  <PageHeading
    :title="$t(publicResponse ? 'service.link' : 'service.mine')"
    :summary="publicResponse ? undefined : $t('service.mineSummary')"
  >
    <q-btn
      v-if="!publicResponse"
      outline
      color="primary"
      no-caps
      :label="$t('common.refresh')"
      @click="refresh"
    />
  </PageHeading>
  <div class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <p v-if="stale && !error" class="muted" role="status">
      {{ $t("service.stale") }}
    </p>
    <section v-if="!publicResponse && swaps.length" class="panel stack">
      <h2>{{ $t("swap.title") }}</h2>
      <article v-for="entry in swaps" :key="entry.id" class="toolbar">
        <div>
          <strong>{{ entry.serviceName }}</strong>
          <p>{{ entry.eventTitle }} · {{ dateTime(entry.startsAt) }}</p>
          <span class="pill REQUESTED">{{ $t("swap." + entry.status) }}</span>
        </div>
        <div
          v-if="entry.canRespond && !session.actor?.simulation"
          class="actions"
        >
          <q-btn
            color="primary"
            no-caps
            :label="$t('swap.accept')"
            @click="respondSwap(entry.id, 'ACCEPTED')"
          /><q-btn
            outline
            color="primary"
            no-caps
            :label="$t('swap.decline')"
            @click="respondSwap(entry.id, 'DECLINED')"
          />
        </div>
      </article>
    </section>
    <section v-if="!publicResponse && tasks.length" class="panel stack">
      <h2>Aufgaben im Ablaufplan</h2>
      <ul>
        <li v-for="(task, index) in tasks" :key="index">
          {{ dateTime(task.startsAt) }} · {{ task.venue }} ·
          <RouterLink
            v-if="task.canOpen"
            :to="'/events/' + task.eventId + '/ablaufplan'"
            >{{ task.eventTitle }}</RouterLink
          >
          <span v-else>{{ task.eventTitle }}</span>
          · {{ task.point }} · <strong>{{ task.title }}</strong>
        </li>
      </ul>
    </section>
    <p
      v-if="!busy && !error && !entries.length && !tasks.length"
      class="panel muted"
    >
      {{ $t("service.noMine") }}
    </p>
    <article
      v-for="entry in entries"
      :key="entry.id"
      class="panel stack"
      :aria-label="entry.serviceName"
    >
      <div class="toolbar">
        <h2>{{ entry.serviceName }}</h2>
        <span :class="['pill', entry.state]">{{
          $t("state." + entry.state)
        }}</span>
      </div>
      <div>
        <strong>{{ entry.event.title }}</strong>
        <p>{{ entry.event.eventGroup.name }}</p>
      </div>
      <p>
        {{ dateTime(entry.event.appointment.startsAt) }} –
        {{ berlinTime(entry.event.appointment.endsAt) }}<br />
        {{
          [
            entry.event.appointment.venue.name,
            entry.event.appointment.venue.room,
            entry.event.appointment.venue.address,
          ]
            .filter(Boolean)
            .join(" · ")
        }}
      </p>
      <div
        v-if="
          entry.canRespond && (publicResponse || !session.actor?.simulation)
        "
        class="actions"
      >
        <q-btn
          v-if="
            entry.state === 'REQUESTED' || entry.state === 'RECONFIRM_PENDING'
          "
          color="primary"
          no-caps
          :label="$t('service.accept')"
          :disable="busy"
          @click="answer(entry.id, 'ACCEPTED')"
        />
        <q-btn
          color="primary"
          outline
          no-caps
          :label="$t('service.decline')"
          :disable="busy"
          @click="answer(entry.id, 'DECLINED')"
        />
      </div>
      <div v-if="entry.canSwap && !publicResponse" class="actions">
        <q-btn
          outline
          color="primary"
          no-caps
          :disable="busy"
          :label="$t('swap.offer')"
          @click="openSwap(entry)"
        />
      </div>
    </article>
    <AbsencePanel
      v-if="!publicResponse && session.actor"
      :person-id="session.actor.personId"
      :writable="!session.actor.simulation"
      show-reason
    />
    <PreferencesPanel
      v-if="!publicResponse"
      :writable="!session.actor?.simulation"
    />
    <CalendarFeeds v-if="!publicResponse && !session.actor?.simulation" />
    <RouterLink v-if="publicResponse" to="/meine-dienste">{{
      $t("service.login")
    }}</RouterLink>
  </div>
  <q-dialog :model-value="!!offering" @update:model-value="offering = undefined"
    ><q-card v-if="offering" class="dialog-panel stack">
      <form class="stack" @submit.prevent="proposeSwap">
        <h2>{{ $t("swap.offer") }} · {{ offering.serviceName }}</h2>
        <Feedback :busy="busy" :error="error" />
        <label class="field"
          >{{ $t("swap.replacement")
          }}<select v-model="replacement">
            <option :value="null">{{ $t("swap.team") }}</option>
            <option
              v-for="person in replacements"
              :key="person.id"
              :value="person.id"
            >
              {{ person.firstName }} {{ person.lastName }}
            </option>
          </select></label
        >
        <div class="actions">
          <q-btn
            type="submit"
            color="primary"
            no-caps
            :disable="busy || !replacements.length"
            :label="$t('swap.offer')"
          /><q-btn
            flat
            no-caps
            :label="$t('common.cancel')"
            @click="offering = undefined"
          />
        </div>
      </form> </q-card
  ></q-dialog>
</template>

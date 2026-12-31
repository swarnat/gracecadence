<script setup lang="ts">
import SearchSelect from "../components/SearchSelect.vue";
import { personChoices } from "../option-search";
import { onMounted, onUnmounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { awaitsAnswer } from "@gemeinde/contracts/service-planning-views";
import { ApiError, api, inBackground, result } from "../api";
import Feedback from "../components/Feedback.vue";
import FormActions from "../components/FormActions.vue";
import FormDialog from "../components/FormDialog.vue";
import AbsencePanel from "../components/AbsencePanel.vue";
import CalendarFeeds from "../components/CalendarFeeds.vue";
import PreferencesPanel from "../components/PreferencesPanel.vue";
import PageHeading from "../components/PageHeading.vue";
import { berlinTime, dateTime } from "../date";
import { useConfirmDecline } from "../decline";
import { useOpenTasks } from "../open-tasks";
import { useSession } from "../session";
import { useTask } from "../task";
import type {
  PersonLabel,
  PersonalAgendaTask,
  PersonalService,
  SwapView,
} from "../types";
const route = useRoute();
const router = useRouter();
const session = useSession();
const publicResponse = route.meta.response === true;
const token = publicResponse
  ? (new URLSearchParams(location.hash.slice(1)).get("token") ?? "")
  : "";
const entries = ref<PersonalService[]>([]);
const tasks = ref<PersonalAgendaTask[]>([]);
const swaps = ref<SwapView[]>([]);
const offering = ref<PersonalService>();
const replacement = ref<string | null>(null);
const replacements = ref<PersonLabel[]>([]);
const { run, error, busy, notice } = useTask();
const { confirmDecline, confirmDeclineSwap } = useConfirmDecline();
const openTasks = useOpenTasks();
let stream: EventSource | undefined;
let timer: ReturnType<typeof setInterval> | undefined;

async function load(background = false) {
  const options = background ? inBackground : {};
  try {
    if (publicResponse) {
      entries.value = [
        await result(
          api.POST("/api/service-link/preview", { body: { token } }),
        ),
      ];
    } else {
      [entries.value, tasks.value, swaps.value] = await Promise.all([
        result(api.GET("/api/my-services", options)),
        session.modules?.agenda
          ? result(api.GET("/api/my-agenda-tasks", options))
          : [],
        session.has("service.swap")
          ? result(api.GET("/api/my-services/swaps", options))
          : [],
      ]);
      if (!background && !session.readOnly)
        void openTasks.noticeShown(entries.value.map(({ id }) => id));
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
function openSwap(entry: PersonalService) {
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
async function respondSwap(swap: SwapView, answer: "ACCEPTED" | "DECLINED") {
  if (answer === "DECLINED" && !(await confirmDeclineSwap(swap))) return;
  return run(async () => {
    await result(
      api.POST("/api/service-swaps/{id}/respond", {
        params: { path: { id: swap.id } },
        body: { answer },
      }),
    );
    await load();
    void openTasks.refresh();
  }, "service.answered");
}
// Background updates must not interrupt with errors, but the page tells
// that it may show an old state until the next successful update.
const stale = ref(false);
function update() {
  void load(true).then(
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
  void run(() => load());
  if (!publicResponse) {
    if (!session.readOnly) {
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

async function answer(
  { id, serviceName, event }: PersonalService,
  status: "ACCEPTED" | "DECLINED",
) {
  const { startsAt } = event.appointment;
  if (
    status === "DECLINED" &&
    !(await confirmDecline({ serviceName, startsAt }))
  )
    return;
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
      void openTasks.refresh();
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
        <div v-if="entry.canRespond && !session.readOnly" class="actions">
          <q-btn
            color="primary"
            no-caps
            :label="$t('swap.accept')"
            @click="respondSwap(entry, 'ACCEPTED')"
          /><q-btn
            outline
            color="primary"
            no-caps
            :label="$t('swap.decline')"
            @click="respondSwap(entry, 'DECLINED')"
          />
        </div>
      </article>
    </section>
    <section v-if="!publicResponse && tasks.length" class="panel stack">
      <h2>{{ $t("service.agendaTasks") }}</h2>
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
      v-if="
        !busy && !error && !entries.length && !tasks.length && !session.readOnly
      "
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
      <p v-if="entry.instructions">
        <RouterLink :to="'/wiki/' + entry.instructions.id">{{
          $t("service.instructions", { title: entry.instructions.title })
        }}</RouterLink>
      </p>
      <div
        v-if="entry.canRespond && (publicResponse || !session.readOnly)"
        class="actions"
      >
        <q-btn
          v-if="awaitsAnswer(entry)"
          color="primary"
          no-caps
          :label="$t('service.accept')"
          :disable="busy"
          @click="answer(entry, 'ACCEPTED')"
        />
        <q-btn
          color="primary"
          outline
          no-caps
          :label="$t('service.decline')"
          :disable="busy"
          @click="answer(entry, 'DECLINED')"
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
      v-if="!publicResponse && session.actor && !session.readOnly"
      :person-id="session.actor.personId"
      writable
      show-reason
    />
    <PreferencesPanel v-if="!publicResponse && !session.readOnly" />
    <CalendarFeeds v-if="!publicResponse && !session.readOnly" />
    <RouterLink v-if="publicResponse" to="/meine-dienste">{{
      $t("service.login")
    }}</RouterLink>
  </div>
  <FormDialog
    :busy="busy"
    :model-value="!!offering"
    @update:model-value="offering = undefined"
    ><q-card v-if="offering" class="dialog-panel stack">
      <form class="stack" @submit.prevent="proposeSwap">
        <h2>{{ $t("swap.offer") }} · {{ offering.serviceName }}</h2>
        <Feedback :busy="busy" :error="error" />
        <SearchSelect
          v-model="replacement"
          :label="$t('swap.replacement')"
          :choices="[
            { id: null, name: $t('swap.team') },
            ...personChoices(replacements),
          ]"
        />
        <FormActions
          :label="$t('swap.offer')"
          :busy="busy"
          :disabled="!replacements.length"
          cancelable
          @cancel="offering = undefined"
        />
      </form> </q-card
  ></FormDialog>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import Feedback from "../../components/Feedback.vue";
import RoutineDialog from "../../components/routines/RoutineDialog.vue";
import RoutineRuns from "../../components/routines/RoutineRuns.vue";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Routine, RoutineOptions } from "../../types";

const { t } = useI18n();
const session = useSession();
const { run, busy, error, notice } = useTask();
const routines = ref<Routine[]>();
const options = ref<RoutineOptions>();
/** The routine in the dialog; "new" for another one. */
const open = ref<Routine | "new">();
const shownRuns = ref("");

async function load() {
  routines.value = await result(api.GET("/api/routines"));
}
void run(async () => {
  options.value = await result(api.GET("/api/routines/options"));
  await load();
});
function saved() {
  open.value = undefined;
  return run(load, "common.saved");
}
const setArchived = ({ id }: Routine, archived: boolean) =>
  run(async () => {
    await result(
      api.PATCH("/api/routines/{id}/archive", {
        params: { path: { id } },
        body: { archived },
      }),
    );
    await load();
  }, "common.saved");

/** The change that starts it, in words. */
function change({ trigger, fromStatus, toStatus }: Routine) {
  const any = t("routines.any");
  return trigger.kind === "MEMBERSHIP"
    ? {
        from: trigger.from ? t("routines.states." + trigger.from) : any,
        to: t("routines.states." + trigger.to),
      }
    : { from: fromStatus ?? any, to: toStatus ?? "" };
}
</script>

<template>
  <p class="muted">{{ $t("routines.summary") }}</p>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <div v-if="options && !session.readOnly">
    <q-btn
      no-caps
      color="primary"
      :label="$t('routines.new')"
      @click="open = 'new'"
    />
  </div>
  <p v-if="routines && !routines.length" class="muted">
    {{ $t("routines.empty") }}
  </p>
  <article
    v-for="routine in routines"
    :key="routine.id"
    class="panel stack"
    :aria-label="routine.name"
  >
    <div class="toolbar">
      <h3>{{ routine.name }}</h3>
      <span v-if="routine.archivedAt" class="muted">{{
        $t("routines.paused")
      }}</span>
    </div>
    <div>
      {{ routine.groupName ?? $t("routines.kinds.PERSON_STATUS") }}:
      {{ $t("routines.change", change(routine)) }}
    </div>
    <div v-if="routine.templateName" class="muted">
      {{ $t("routines.sendsMail", { template: routine.templateName }) }}
    </div>
    <div v-if="routine.followUp" class="muted">
      {{ $t("routines.addsTask", { title: routine.followUp.title }) }}
    </div>
    <div class="actions">
      <template v-if="!session.readOnly">
        <q-btn
          flat
          no-caps
          color="primary"
          :label="$t('common.edit')"
          :aria-label="$t('routines.editLabel', { name: routine.name })"
          @click="open = routine"
        />
        <q-btn
          flat
          no-caps
          color="primary"
          :label="$t(routine.archivedAt ? 'routines.resume' : 'routines.pause')"
          :disable="busy"
          @click="setArchived(routine, !routine.archivedAt)"
        />
      </template>
      <q-btn
        flat
        no-caps
        color="primary"
        :label="$t('routines.runs')"
        :aria-expanded="shownRuns === routine.id"
        @click="shownRuns = shownRuns === routine.id ? '' : routine.id"
      />
    </div>
    <RoutineRuns v-if="shownRuns === routine.id" :routine-id="routine.id" />
  </article>
  <RoutineDialog
    v-if="open && options"
    :routine="open === 'new' ? undefined : open"
    :options="options"
    @saved="saved"
    @close="open = undefined"
  />
</template>

<script setup lang="ts">
import FormActions from "./FormActions.vue";
import FormDialog from "./FormDialog.vue";
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { ApiError, api, result } from "../api";
import { useConfirm } from "../confirm";
import { berlinDay } from "../date";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import type { AbsenceInput, AbsenceView } from "../types";
const props = defineProps<{
  personId: string;
  writable: boolean;
  showReason: boolean;
}>();
const rows = ref<AbsenceView[]>([]);
const visible = ref(false);
const draft = ref<AbsenceInput & { id?: string }>();
const { run, busy, error, notice } = useTask();
const { t } = useI18n();
const confirm = useConfirm();
const params = () => ({ path: { id: props.personId } });
async function load() {
  try {
    rows.value = await result(
      api.GET("/api/people/{id}/absences", { params: params() }),
    );
    visible.value = true;
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 403) throw error;
    visible.value = false;
  }
}
void run(load);
function start(row?: AbsenceView) {
  const today = berlinDay();
  draft.value = row ? { ...row } : { from: today, through: today, reason: "" };
}
function save() {
  return run(async () => {
    if (!draft.value) return;
    const { id: absenceId, from, through, reason } = draft.value;
    const body = {
      from,
      through,
      reason: props.showReason ? reason || null : undefined,
    };
    if (absenceId)
      await result(
        api.PATCH("/api/people/{id}/absences/{absenceId}", {
          params: { path: { id: props.personId, absenceId } },
          body,
        }),
      );
    else
      await result(
        api.POST("/api/people/{id}/absences", { params: params(), body }),
      );
    draft.value = undefined;
    await load();
  }, "common.saved");
}
async function remove(absenceId: string) {
  const confirmed = await confirm({
    title: t("availability.remove"),
    message: t("availability.removeMessage"),
    action: t("common.delete"),
    danger: true,
  });
  if (!confirmed) return;
  return run(async () => {
    await result(
      api.DELETE("/api/people/{id}/absences/{absenceId}", {
        params: { path: { id: props.personId, absenceId } },
      }),
    );
    await load();
  }, "common.saved");
}
</script>

<template>
  <section v-if="visible || error" class="panel stack">
    <div class="toolbar">
      <h2>{{ $t("availability.absences") }}</h2>
      <q-btn
        v-if="writable && visible"
        outline
        color="primary"
        no-caps
        :label="$t('availability.add')"
        @click="start()"
      />
    </div>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <p v-if="visible && !rows.length" class="muted">
      {{ $t("availability.empty") }}
    </p>
    <article v-for="row in rows" :key="row.id" class="toolbar">
      <div>
        <strong
          >{{ row.from.split("-").reverse().join(".") }} –
          {{ row.through.split("-").reverse().join(".") }}</strong
        >
        <p v-if="row.reason">{{ row.reason }}</p>
      </div>
      <div v-if="writable" class="actions">
        <q-btn
          flat
          no-caps
          :label="$t('common.edit')"
          @click="start(row)"
        /><q-btn
          flat
          no-caps
          :label="$t('availability.remove')"
          @click="remove(row.id)"
        />
      </div>
    </article>
  </section>
  <FormDialog
    :busy="busy"
    :model-value="!!draft"
    @update:model-value="draft = undefined"
    ><q-card v-if="draft" class="dialog-panel stack">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(draft.id ? "common.edit" : "availability.add") }}</h2>
        <Feedback :busy="busy" :error="error" />
        <div class="fields">
          <label class="field"
            >{{ $t("availability.from")
            }}<input v-model="draft.from" type="date" required /></label
          ><label class="field"
            >{{ $t("availability.through")
            }}<input
              v-model="draft.through"
              type="date"
              :min="draft.from"
              required
          /></label>
        </div>
        <label v-if="showReason" class="field"
          >{{ $t("availability.reason")
          }}<textarea v-model="draft.reason" maxlength="300" />
        </label>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="draft = undefined"
        />
      </form> </q-card
  ></FormDialog>
</template>

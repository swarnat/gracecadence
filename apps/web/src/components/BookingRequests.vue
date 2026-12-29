<script setup lang="ts">
import { reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { dateTime } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";
import type { BookingView } from "../types";
import BookingOccasion from "./BookingOccasion.vue";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";

/** Open booking requests, decided one by one or for a whole series. */
defineProps<{ requests: BookingView[] }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const session = useSession();
const { run, busy, error, notice } = useTask();
const declining = ref<BookingView>();
const reason = ref("");
/** Requests to decide on their own although they belong to a series. */
const single = reactive(new Set<string>());

const seriesOf = ({ series }: BookingView) =>
  series && series.requests > 1 ? series : undefined;
const wholeSeries = (request: BookingView) =>
  !!seriesOf(request) && !single.has(request.id);
function chooseScope({ id }: BookingView, whole: boolean) {
  if (whole) single.delete(id);
  else single.add(id);
}

type Decision = "CONFIRMED" | "REJECTED";
async function decideSeries(id: string, body: { status: Decision }) {
  const { decided, occupied } = await result(
    api.PATCH("/api/resources/bookings/{id}/series", {
      params: { path: { id } },
      body,
    }),
  );
  const done = t("resources.seriesDecided", { count: decided });
  notice.value = occupied.length
    ? `${done} ${t("resources.seriesOccupied", {
        dates: occupied.map(({ startsAt }) => dateTime(startsAt)).join(", "),
      })}`
    : done;
}
function decide(request: BookingView, status: Decision) {
  const body = {
    status,
    reason: status === "REJECTED" ? reason.value : undefined,
  };
  return run(async () => {
    if (wholeSeries(request)) await decideSeries(request.id, body);
    else {
      await result(
        api.PATCH("/api/resources/bookings/{id}", {
          params: { path: { id: request.id } },
          body,
        }),
      );
      notice.value = t("common.saved");
    }
    declining.value = undefined;
    emit("changed");
  });
}
function decline(request: BookingView) {
  reason.value = "";
  declining.value = request;
}
</script>

<template>
  <section class="panel stack" aria-labelledby="booking-requests">
    <h2 id="booking-requests">{{ $t("resources.pending") }}</h2>
    <Feedback v-if="!declining" :error="error" :busy="busy" :notice="notice" />
    <p v-if="!requests.length" class="muted">
      {{ $t("resources.noPending") }}
    </p>
    <article v-for="entry in requests" :key="entry.id" class="toolbar request">
      <div>
        <strong>{{ entry.resourceName }}</strong>
        <p>{{ dateTime(entry.startsAt) }} – {{ dateTime(entry.endsAt) }}</p>
        <BookingOccasion :booking="entry" @saved="emit('changed')" />
        <label v-if="seriesOf(entry)" class="check">
          <input
            type="checkbox"
            :checked="wholeSeries(entry)"
            :disabled="session.readOnly"
            @change="
              chooseScope(entry, ($event.target as HTMLInputElement).checked)
            "
          />
          {{
            $t("resources.wholeSeries", {
              count: seriesOf(entry)?.requests,
              until: dateTime(seriesOf(entry)?.until ?? entry.endsAt),
            })
          }}
        </label>
      </div>
      <div v-if="!session.readOnly" class="actions">
        <q-btn
          outline
          no-caps
          color="primary"
          :label="
            $t(
              wholeSeries(entry)
                ? 'resources.confirmSeries'
                : 'resources.confirm',
            )
          "
          :disable="busy"
          @click="decide(entry, 'CONFIRMED')"
        />
        <q-btn
          flat
          no-caps
          :label="
            $t(
              wholeSeries(entry)
                ? 'resources.rejectSeries'
                : 'resources.reject',
            )
          "
          :disable="busy"
          @click="decline(entry)"
        />
      </div>
    </article>
  </section>
  <q-dialog
    :model-value="!!declining"
    @update:model-value="declining = undefined"
  >
    <q-card v-if="declining" class="dialog-panel">
      <form class="stack" @submit.prevent="decide(declining, 'REJECTED')">
        <h2>
          {{
            $t(
              wholeSeries(declining)
                ? "resources.rejectSeries"
                : "resources.reject",
            )
          }}
        </h2>
        <Feedback :error="error" :busy="busy" />
        <label class="field"
          >{{ $t("resources.reason") }}
          <textarea v-model="reason" maxlength="300" required />
        </label>
        <FormActions
          :label="
            $t(
              wholeSeries(declining)
                ? 'resources.rejectSeries'
                : 'resources.reject',
            )
          "
          :busy="busy"
          cancelable
          @cancel="declining = undefined"
        />
      </form>
    </q-card>
  </q-dialog>
</template>

<style scoped>
.request {
  border-top: 1px solid var(--line);
  padding-top: var(--space-2);
}
</style>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { api, result } from "../../api";
import { berlinDay, berlinTime, dateTime, formatToday } from "../../date";
import { useLatest } from "../../latest";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Meeting, MeetingPage, MeetingPeriod } from "../../types";
import BookingPill from "../BookingPill.vue";
import Feedback from "../Feedback.vue";
import IconButton from "../IconButton.vue";
import PageButtons from "../PageButtons.vue";
import { namedMeeting, useMeetingArchive } from "./meeting-archive";
import MeetingDialog from "./MeetingDialog.vue";

/** The meetings of a group, for its members and everybody with the right. */
const props = defineProps<{ group: { id: string; name: string } }>();
const session = useSession();
const { run, busy, error, notice } = useTask();
const period = ref<MeetingPeriod>("upcoming");
const page = ref(1);
const list = ref<MeetingPage>();
const dialog = ref<Meeting | "new">();
const editable = computed(() => !!list.value?.canEdit && !session.readOnly);

const latest = useLatest((signal, id: string) =>
  result(
    api.GET("/api/groups/{id}/meetings", {
      params: {
        path: { id },
        query: { period: period.value, page: page.value },
      },
      signal,
    }),
  ),
);
async function load(): Promise<void> {
  const loaded = await latest.run(props.group.id);
  if (!loaded) return;
  // The last meeting of a page leaves an empty page behind.
  if (!loaded.meetings.length && page.value > 1) {
    page.value--;
    return load();
  }
  list.value = loaded;
}
function show(next: number) {
  page.value = next;
  return run(load);
}
watch(
  () => props.group.id,
  () => {
    list.value = undefined;
    period.value = "upcoming";
    void show(1);
  },
  { immediate: true },
);
function saved() {
  dialog.value = undefined;
  return run(load, "common.saved");
}
const when = ({ startsAt, endsAt }: Meeting) =>
  berlinDay(startsAt) === berlinDay(endsAt)
    ? `${formatToday(new Date(startsAt))}, ${berlinTime(startsAt)}–${berlinTime(endsAt)}`
    : `${dateTime(startsAt)} – ${dateTime(endsAt)}`;
/** The booked room stands for the place when both have the same name. */
const isRoom = ({ location, resources }: Meeting) =>
  resources.some(({ name }) => name === location);
const archive = useMeetingArchive(run, load);
</script>

<template>
  <section
    v-if="list?.canRead || error"
    class="panel stack no-print"
    aria-labelledby="group-meetings"
  >
    <div class="toolbar">
      <h2 id="group-meetings">{{ $t("meetings.title") }}</h2>
      <div class="actions">
        <select
          v-model="period"
          :aria-label="$t('meetings.period')"
          @change="show(1)"
        >
          <option value="upcoming">{{ $t("meetings.upcoming") }}</option>
          <option value="past">{{ $t("meetings.past") }}</option>
        </select>
        <q-btn
          v-if="editable"
          color="primary"
          no-caps
          :label="$t('meetings.new')"
          @click="dialog = 'new'"
        />
      </div>
    </div>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <div v-if="list?.meetings.length" class="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ $t("meetings.when") }}</th>
            <th scope="col">{{ $t("meetings.what") }}</th>
            <th scope="col">{{ $t("meetings.where") }}</th>
            <th v-if="editable"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in list.meetings" :key="item.id">
            <td>{{ when(item) }}</td>
            <td>
              {{ item.title }}
              <span v-if="item.rule" class="gp-badge">{{
                $t(item.detached ? "series.detached" : "meetings.series")
              }}</span>
              <p v-if="item.event?.title" class="small muted">
                {{ $t("meetings.eventOf", { title: item.event.title }) }}
              </p>
            </td>
            <td>
              <template v-if="!isRoom(item)">{{ item.location }}</template>
              <div
                v-for="resource in item.resources"
                :key="resource.id"
                class="small"
              >
                {{ resource.name }} <BookingPill :status="resource.status" />
              </div>
            </td>
            <td v-if="editable">
              <div class="actions">
                <q-btn
                  flat
                  no-caps
                  :label="$t('common.edit')"
                  :aria-label="$t('meetings.editNamed', namedMeeting(item))"
                  :disable="busy"
                  @click="dialog = item"
                />
                <IconButton
                  icon="remove"
                  :label="$t('meetings.removeNamed', namedMeeting(item))"
                  :disabled="busy"
                  @click="archive(item, 'single')"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="list && !busy" class="muted">
      {{
        $t(period === "past" ? "meetings.nonePast" : "meetings.noneUpcoming")
      }}
    </p>
    <PageButtons
      v-if="list"
      :page="page"
      :has-more="list.hasMore"
      :busy="busy"
      @page="show"
    />
    <MeetingDialog
      v-if="dialog"
      :group="group"
      :meeting="dialog === 'new' ? undefined : dialog"
      @saved="saved"
      @close="dialog = undefined"
    />
  </section>
</template>

<style scoped>
.toolbar select {
  width: auto;
}
</style>

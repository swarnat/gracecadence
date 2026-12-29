<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { dateTime } from "../../date";
import { useLatest } from "../../latest";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type {
  Meeting,
  MeetingCheckInput,
  MeetingConflicts,
  ResourceView,
} from "../../types";
import BookingPill from "../BookingPill.vue";
import Feedback from "../Feedback.vue";

/** Chooses the resources of a meeting and shows when they are taken. */
const props = defineProps<{
  /** Resources that the meeting has booked already. */
  booked: Meeting["resources"];
  /** Times of the meeting or series; missing while they are incomplete. */
  planned?: Omit<MeetingCheckInput, "resourceIds">;
}>();
const chosen = defineModel<string[]>({ required: true });
const emit = defineEmits<{ room: [name: string, chosen: boolean] }>();
const { t } = useI18n();
const session = useSession();

const { run, busy, error } = useTask();
const bookable = ref<ResourceView[]>([]);
if (session.modules?.resources && session.has("resource.book"))
  void run(async () => {
    bookable.value = await result(
      api.GET("/api/resources", { params: { query: { purpose: "book" } } }),
    );
  });

const options = computed(() => [
  ...props.booked,
  ...bookable.value
    .filter(({ id }) => !props.booked.some((item) => item.id === id))
    .map(({ id, name }) => ({ id, name, status: undefined })),
]);

const conflicts = ref<MeetingConflicts>([]);
const check = useLatest((signal, body: MeetingCheckInput) =>
  result(api.POST("/api/meetings/check-resources", { body, signal })),
);
const request = computed(() =>
  props.planned && chosen.value.length
    ? JSON.stringify({ ...props.planned, resourceIds: chosen.value })
    : "",
);
/** A failed check says nothing about whether the resources are free. */
const unchecked = ref(false);
watch(
  request,
  (body) => {
    conflicts.value = [];
    unchecked.value = false;
    error.value = "";
    if (!body) {
      check.abort();
      return;
    }
    void run(async () => {
      try {
        const found = await check.run(JSON.parse(body) as MeetingCheckInput);
        if (found) conflicts.value = found;
      } catch (cause) {
        unchecked.value = true;
        throw cause;
      }
    });
  },
  { immediate: true },
);

const listedDates = 3;
function occupied(resourceId: string) {
  const dates = conflicts.value
    .filter((entry) => entry.resourceId === resourceId)
    .map(({ startsAt }) => dateTime(startsAt));
  if (!dates.length) return "";
  const listed = dates.slice(0, listedDates).join(", ");
  const count = dates.length - listedDates;
  return t("meetings.occupied", {
    dates:
      count > 0 ? t("meetings.occupiedMore", { dates: listed, count }) : listed,
  });
}
/** A chosen room is usually the place of the meeting as well. */
function suggestPlace(id: string) {
  const room = bookable.value.find((item) => item.id === id);
  if (room?.kind === "ROOM") emit("room", room.name, chosen.value.includes(id));
}
</script>

<template>
  <Feedback v-if="!options.length" :error="error" />
  <fieldset v-else class="stack">
    <legend>{{ $t("meetings.resources") }}</legend>
    <Feedback :error="error" :busy="busy" />
    <p v-if="unchecked" class="small occupied" role="status">
      {{ $t("meetings.unchecked") }}
    </p>
    <div v-for="item in options" :key="item.id">
      <div class="toolbar">
        <label class="check">
          <input
            v-model="chosen"
            type="checkbox"
            :value="item.id"
            @change="suggestPlace(item.id)"
          />
          {{ item.name }}
        </label>
        <BookingPill v-if="item.status" :status="item.status" />
      </div>
      <p v-if="occupied(item.id)" class="small occupied" role="status">
        {{ occupied(item.id) }}
      </p>
    </div>
    <small class="muted">{{ $t("meetings.resourcesHint") }}</small>
  </fieldset>
</template>

<style scoped>
.occupied {
  color: var(--warning);
}
</style>

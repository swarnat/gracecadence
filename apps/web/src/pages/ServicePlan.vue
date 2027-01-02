<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { api, result } from "../api";
import { inCampus } from "../campus-filter";
import CampusFilter from "../components/CampusFilter.vue";
import PageHeading from "../components/PageHeading.vue";
import PositionCard from "../components/PositionCard.vue";
import RequestDialog from "../components/RequestDialog.vue";
import Feedback from "../components/Feedback.vue";
import FormDialog from "../components/FormDialog.vue";
import { addDays, berlinDay, dateTime, berlinMidnight } from "../date";
import { useLatest } from "../latest";
import { useWithdrawPosition } from "../position-actions";
import { useSession } from "../session";
import { useTask } from "../task";
import type { EventDetail, EventGroup, Position } from "../types";

const session = useSession();
const route = useRoute();
const anchor = ref(berlinDay());
const filter = ref("");
const categoryId = ref("");
const groups = ref<EventGroup[]>([]);
const campusId = ref("");
const loaded = ref<EventDetail[]>([]);
/** An event group belongs to one campus, so its filter goes first. */
const events = computed(() =>
  filter.value
    ? loaded.value
    : loaded.value.filter(({ eventGroup }) =>
        inCampus(campusId.value, eventGroup.campusId),
      ),
);
const ask = ref<Position>();
const asking = computed({
  get: () => !!ask.value,
  set: (value: boolean) => {
    if (!value) ask.value = undefined;
  },
});
const { run, error, busy, notice } = useTask();
const services = computed(() =>
  [
    ...new Map(
      events.value.flatMap((event) =>
        event.positions.map(
          (position) => [position.service.id, position.service] as const,
        ),
      ),
    ).values(),
  ].sort(
    (left, right) =>
      left.category.name.localeCompare(right.category.name) ||
      left.name.localeCompare(right.name),
  ),
);
const categories = computed(() => [
  ...new Map(
    services.value.map((service) => [service.category.id, service.category]),
  ).values(),
]);
const shownServices = computed(() =>
  services.value.filter(
    (service) => !categoryId.value || service.category.id === categoryId.value,
  ),
);
const open = computed(
  () =>
    events.value
      .flatMap((event) => event.positions)
      .filter(
        (position) =>
          position.state === "OPEN" &&
          (!categoryId.value ||
            position.service.category.id === categoryId.value),
      ).length,
);

const plan = useLatest((signal, day: string, eventGroupId?: string) =>
  result(
    api.GET("/api/service-plan", {
      params: {
        query: {
          from: berlinMidnight(day),
          to: berlinMidnight(addDays(day, 28)),
          eventGroupId,
        },
      },
      signal,
    }),
  ),
);
async function load() {
  if (!anchor.value) return;
  const visible = await plan.run(anchor.value, filter.value || undefined);
  if (!visible) return;
  loaded.value = visible;
}
watch(categories, (offered) => {
  if (!offered.some((category) => category.id === categoryId.value))
    categoryId.value = "";
});
void run(async () => {
  groups.value = await result(api.GET("/api/event-groups"));
  const selectedGroup = groups.value.find(
    (group) => group.id === route.query.eventGroupId,
  );
  if (selectedGroup) filter.value = selectedGroup.id;
  else await load();
});
watch([anchor, filter], () => void run(load));
function requested() {
  ask.value = undefined;
  return run(load, "service.requestSent");
}
const { confirmWithdraw, withdrawPosition } = useWithdrawPosition();
async function withdraw(positionId: string) {
  if (busy.value || !(await confirmWithdraw())) return;
  return run(async () => {
    await withdrawPosition(positionId);
    await load();
  }, "common.saved");
}
</script>

<template>
  <PageHeading :title="$t('service.title')" :summary="$t('service.summary')"
    ><span class="pill OPEN">{{
      $t("service.openCount", { count: open })
    }}</span></PageHeading
  >
  <div class="panel stack">
    <div class="toolbar">
      <div class="actions">
        <q-btn
          outline
          color="primary"
          :aria-label="$t('service.previous')"
          label="‹"
          @click="anchor = addDays(anchor, -28)"
        />
        <q-btn
          outline
          color="primary"
          :aria-label="$t('service.next')"
          label="›"
          @click="anchor = addDays(anchor, 28)"
        />
        <label class="field"
          >{{ $t("calendar.begins") }} <input v-model="anchor" type="date"
        /></label>
      </div>
      <label class="field"
        >{{ $t("calendar.filter") }}
        <select v-model="filter">
          <option value="">{{ $t("calendar.allGroups") }}</option>
          <option v-for="group in groups" :key="group.id" :value="group.id">
            {{ group.name }}
          </option>
        </select>
      </label>
    </div>
    <CampusFilter v-show="!filter" v-model="campusId" :groups="groups" />
    <label v-if="categories.length" class="field">
      {{ $t("service.categoryFilter") }}
      <select v-model="categoryId">
        <option value="">{{ $t("service.allCategories") }}</option>
        <option
          v-for="category in categories"
          :key="category.id"
          :value="category.id"
        >
          {{ category.name }}
        </option>
      </select>
    </label>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <p v-if="!events.length && !busy" class="muted">
      {{ $t("service.nothing") }}
    </p>
    <div v-else class="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ $t("calendar.event") }}</th>
            <th v-for="service in shownServices" :key="service.id" scope="col">
              <span class="small muted">{{ service.category.name }}</span><br />
              {{ service.name }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="event in events" :key="event.id">
            <th scope="row">
              <RouterLink :to="'/events/' + event.id">{{
                event.appointment.title
              }}</RouterLink><br />{{ dateTime(event.appointment.startsAt)
              }}<br />
              <RouterLink :to="'/eventgruppen/' + event.eventGroupId">{{
                event.eventGroup.name
              }}</RouterLink>
            </th>
            <td v-for="service in shownServices" :key="service.id">
              <div class="stack">
                <PositionCard
                  v-for="position in event.positions.filter(
                    (item) => item.service.id === service.id,
                  )"
                  :key="position.id"
                  :position="position"
                  :writable="event.canAssign && !session.readOnly"
                  @request="ask = position"
                  @withdraw="withdraw(position.id)"
                />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
  <FormDialog v-model="asking"
    ><RequestDialog
      v-if="ask"
      :id="ask.id"
      :replacement="!!ask.attempts.length"
      @saved="requested"
      @cancel="ask = undefined"
  /></FormDialog>
</template>

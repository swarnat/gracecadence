<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import PageHeading from "../components/PageHeading.vue";
import PositionCard from "../components/PositionCard.vue";
import RequestDialog from "../components/RequestDialog.vue";
import Feedback from "../components/Feedback.vue";
import { addDays, berlinDay, dateTime, berlinMidnight } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";

const session = useSession();
const route = useRoute();
const anchor = ref(berlinDay());
const filter = ref("");
const categoryId = ref("");
const groups = ref<z.infer<typeof dto.eventGroup>[]>([]);
const events = ref<z.infer<typeof dto.eventDetail>[]>([]);
const ask = ref<z.infer<typeof dto.position>>();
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

let requestVersion = 0;
async function load() {
  const version = ++requestVersion;
  if (!anchor.value) return;
  const from = berlinMidnight(anchor.value);
  const to = berlinMidnight(addDays(anchor.value, 28));
  const visible = await result(
    api.GET("/api/service-plan", {
      params: { query: { from, to, eventGroupId: filter.value || undefined } },
    }),
  );
  if (version !== requestVersion) return;
  events.value = visible;
  if (!categories.value.some((category) => category.id === categoryId.value))
    categoryId.value = "";
}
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
function withdraw(positionId: string) {
  if (busy.value || !window.confirm("Diese Einteilung zurückziehen?")) return;
  return run(async () => {
    await result(
      api.POST("/api/positions/{id}/withdraw", {
        params: { path: { id: positionId } },
      }),
    );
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
    <label v-if="categories.length" class="field">
      Dienstkategorie filtern
      <select v-model="categoryId">
        <option value="">Alle Dienstkategorien</option>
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
                  :writable="event.canAssign && !session.actor?.simulation"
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
  <q-dialog v-model="asking"
    ><RequestDialog
      v-if="ask"
      :id="ask.id"
      :replacement="!!ask.attempts.length"
      @saved="requested"
      @cancel="ask = undefined"
  /></q-dialog>
</template>

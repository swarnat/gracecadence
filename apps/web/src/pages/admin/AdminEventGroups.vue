<script setup lang="ts">
import { eventGroupColors } from "../../event-group-colors";
import { eventGroupColorOptions } from "@gemeinde/contracts/events";
import { api, result } from "../../api";
import { useEntityForm } from "../../entity-form";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { EventGroup, EventGroupInput } from "../../types";
import { useAdminStore } from "./store";

const session = useSession();
const store = useAdminStore();
const { run, error, busy, notice } = useTask();

const form = useEntityForm<EventGroup, EventGroupInput>({
  empty: () => ({
    name: "",
    campusId: store.eventCampuses[0]?.id ?? "",
    color: undefined,
    description: "",
    swapNeedsApproval: false,
  }),
  fromItem: (item) => ({
    name: item.name,
    campusId: item.campusId,
    color: item.color,
    description: item.description,
    swapNeedsApproval: item.swapNeedsApproval,
  }),
  create: (body) => result(api.POST("/api/event-groups", { body })),
  update: (id, body) =>
    result(
      api.PATCH("/api/event-groups/{id}", { params: { path: { id } }, body }),
    ),
  reload: () => store.reload("eventGroups"),
});
const draft = form.draft;
void run(async () => {
  await store.ensure("directory", "eventGroups", "venues");
  if (!form.id.value) form.edit();
});
const campusName = (id: string) =>
  store.allCampuses.find((campus) => campus.id === id)?.name;
const lacksVenue = (item: EventGroup) =>
  !item.archivedAt &&
  store.campusesWithoutVenue.some((campus) => campus.id === item.campusId);
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <p v-if="!store.visibleEventGroups.length" class="muted">
    {{ $t("common.empty") }}
  </p>
  <div
    v-for="item in store.visibleEventGroups"
    :key="item.id"
    class="toolbar admin-row"
  >
    <div class="event-group-label">
      <span
        class="color-swatch"
        aria-hidden="true"
        :style="{ backgroundColor: eventGroupColors[item.color] }"
      ></span>
      <span
        ><RouterLink :to="'/eventgruppen/' + item.id">{{
          item.name
        }}</RouterLink>
        · {{ campusName(item.campusId) }}
        <span v-if="lacksVenue(item)" class="missing"
          >· {{ $t("admin.noVenue") }}</span
        ></span
      >
    </div>
    <q-btn
      v-if="!session.readOnly"
      flat
      no-caps
      :label="$t('common.edit')"
      @click="form.edit(item)"
    />
  </div>
  <form
    v-if="!session.readOnly && store.eventCampuses.length"
    class="stack"
    @submit.prevent="run(form.save, 'common.saved')"
  >
    <div class="fields">
      <label class="field"
        >{{ $t("common.name") }} <input v-model="draft.name" required
      /></label>
      <label class="field"
        >{{ $t("person.campusId") }}
        <select v-model="draft.campusId" required>
          <option
            v-for="item in store.eventCampuses"
            :key="item.id"
            :value="item.id"
          >
            {{ item.name }}
          </option>
        </select></label
      >
      <label class="field">
        {{ $t("admin.eventGroupColor") }}
        <select v-model="draft.color">
          <option v-if="!form.id.value" :value="undefined">
            {{ $t("admin.automaticColor") }}
          </option>
          <option
            v-for="color in eventGroupColorOptions"
            :key="color"
            :value="color"
          >
            {{ $t(`admin.eventGroupColors.${color}`) }}
          </option>
        </select>
      </label>
    </div>
    <label class="field">
      {{ $t("admin.description") }}
      <textarea v-model="draft.description" rows="3" maxlength="4000" />
    </label>
    <label class="check"
      ><input v-model="draft.swapNeedsApproval" type="checkbox" />
      {{ $t("swap.needsApproval") }}</label
    >
    <FormActions
      :label="$t(form.id.value ? 'common.save' : 'common.add')"
      :busy="busy"
      :cancelable="!!form.id.value"
      @cancel="form.edit()"
    />
  </form>
</template>

<style scoped>
.missing {
  color: var(--warning);
  font-weight: 600;
}
.event-group-label {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.color-swatch {
  width: 10px;
  height: 10px;
  flex: none;
  border-radius: 3px;
}
</style>

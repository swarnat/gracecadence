<script setup lang="ts">
import { useRoute } from "vue-router";
import { api, result } from "../../api";
import { useEntityForm } from "../../entity-form";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Venue, VenueInput } from "../../types";
import { useAdminStore } from "./store";

const route = useRoute();
const session = useSession();
const store = useAdminStore();
const { run, error, busy, notice } = useTask();

/** A link from event planning names the campus that lacks a venue. */
function defaultCampus() {
  const requested = store.venueCampuses.find(
    ({ id }) => id === route.query.standort,
  );
  return (requested ?? store.venueCampuses[0])?.id ?? "";
}
const form = useEntityForm<Venue, VenueInput>({
  empty: () => ({ name: "", campusId: defaultCampus(), room: "", address: "" }),
  fromItem: (item) => ({
    name: item.name,
    campusId: item.campusId,
    address: item.address ?? "",
    room: item.room ?? "",
  }),
  create: (body) => result(api.POST("/api/venues", { body })),
  update: (id, body) =>
    result(api.PATCH("/api/venues/{id}", { params: { path: { id } }, body })),
  reload: () => store.reload("venues"),
});
const draft = form.draft;
void run(async () => {
  await store.ensure("directory", "venues");
  if (!form.id.value) form.edit();
});
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <p v-if="!store.visibleVenues.length" class="muted">
    {{ $t("common.empty") }}
  </p>
  <div
    v-for="item in store.visibleVenues"
    :key="item.id"
    class="toolbar admin-row"
  >
    <div>{{ item.name }} · {{ item.room ?? item.address }}</div>
    <q-btn
      v-if="!session.readOnly"
      flat
      no-caps
      :label="$t('common.edit')"
      @click="form.edit(item)"
    />
  </div>
  <form
    v-if="!session.readOnly && store.venueCampuses.length"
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
            v-for="item in store.venueCampuses"
            :key="item.id"
            :value="item.id"
          >
            {{ item.name }}
          </option>
        </select></label
      >
      <label class="field"
        >{{ $t("admin.room") }} <input v-model="draft.room"
      /></label>
      <label class="field"
        >{{ $t("admin.address") }} <input v-model="draft.address"
      /></label>
    </div>
    <FormActions
      :label="$t(form.id.value ? 'common.save' : 'common.add')"
      :busy="busy"
      :cancelable="!!form.id.value"
      @cancel="form.edit()"
    />
  </form>
</template>

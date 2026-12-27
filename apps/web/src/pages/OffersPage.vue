<script setup lang="ts">
import { offerPermissions } from "@gemeinde/contracts/access";
import { computed, ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import GroupTypeFilter from "../components/groups/GroupTypeFilter.vue";
import OfferDialog from "../components/OfferDialog.vue";
import PageHeading from "../components/PageHeading.vue";
import { formatDay, formatDayRange } from "../date";
import { useLatest } from "../latest";
import { useSession } from "../session";
import { useTask } from "../task";
import { useTypeFilter } from "../type-filter";
import type { NamedRecord, OfferGroup, OfferType } from "../types";

const session = useSession();
const { run, error, busy, notice } = useTask();
const permitted = computed(() => session.hasAny(offerPermissions));
const groups = ref<OfferGroup[]>([]);
const editing = ref<OfferGroup | "new">();
const types = ref<OfferType[]>([]);
const campuses = ref<NamedRecord[]>([]);
const {
  typeId,
  types: usedTypes,
  shown: shownGroups,
} = useTypeFilter(() => groups.value);

/** A new offer needs the rights for the group and for its registration. */
const mayCreate = (campusId?: string) =>
  session.can("group.edit", { campusId }) &&
  session.can("registration.manage", { campusId });
const ownCampuses = computed(() =>
  campuses.value.filter(({ id }) => mayCreate(id)),
);
const canCreate = computed(
  () => !session.readOnly && (mayCreate() || ownCampuses.value.length > 0),
);

const latestGroups = useLatest((signal) =>
  result(api.GET("/api/offers", { signal })),
);
async function load() {
  groups.value = (await latestGroups.run()) ?? groups.value;
}
if (permitted.value)
  void run(async () => {
    const [directory, known] = await Promise.all([
      result(api.GET("/api/directory")),
      session.has("registration.manage")
        ? result(api.GET("/api/offers/types"))
        : Promise.resolve([]),
      load(),
    ]);
    campuses.value = directory.campuses;
    types.value = known;
  });
</script>

<template>
  <PageHeading :title="$t('offers.title')" :summary="$t('offers.summary')">
    <q-btn
      v-if="canCreate && types.length"
      color="primary"
      no-caps
      :label="$t('offers.add')"
      @click="editing = 'new'"
    />
  </PageHeading>
  <p v-if="!permitted" class="error" role="alert">
    {{ $t("offers.forbidden") }}
  </p>
  <div v-else class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <p v-if="!groups.length && !busy && !error" class="panel muted">
      {{ $t("offers.empty") }}
      <template v-if="canCreate && !types.length">{{
        $t("offers.noType")
      }}</template>
    </p>
    <div v-if="usedTypes.length > 1" class="panel">
      <GroupTypeFilter v-model="typeId" :types="usedTypes" />
    </div>
    <section
      v-for="group in shownGroups"
      :key="group.id"
      class="panel toolbar"
      :aria-label="group.name"
    >
      <div>
        <h2>
          <RouterLink :to="'/angebote/' + group.id">{{
            group.name
          }}</RouterLink>
        </h2>
        <p class="muted">{{ group.type.name }}</p>
        <p v-if="group.offer" class="muted">
          {{ formatDayRange(group.offer.startsOn, group.offer.endsOn) }} ·
          {{ $t("offers.deadline") }}: {{ formatDay(group.offer.deadline) }} ·
          {{ $t("offers.capacity") }}: {{ group.offer.capacity }}
        </p>
        <p v-else class="muted">{{ $t("offers.notConfigured") }}</p>
      </div>
      <q-btn
        v-if="group.canManage && !session.readOnly"
        outline
        no-caps
        color="primary"
        :label="$t(group.offer ? 'common.edit' : 'offers.setUp')"
        :aria-label="
          $t(group.offer ? 'offers.editLabel' : 'offers.setUpLabel', {
            name: group.name,
          })
        "
        @click="editing = group"
      />
    </section>
  </div>
  <OfferDialog
    v-model="editing"
    :types="types"
    :campuses="ownCampuses"
    :campus-optional="mayCreate()"
    @created="run(load)"
    @saved="run(load, 'common.saved')"
  />
</template>

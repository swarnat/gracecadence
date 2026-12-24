<script setup lang="ts">
import { computed, ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import OfferDialog from "../components/OfferDialog.vue";
import PageHeading from "../components/PageHeading.vue";
import { formatDay, formatDayRange } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";
import type { Group, GroupType, NamedRecord, OfferGroup } from "../types";

const session = useSession();
const { run, error, busy, notice } = useTask();
const permitted = computed(() => session.has("registration.manage"));
const groups = ref<OfferGroup[]>([]);
const editing = ref<OfferGroup | "new">();
const types = ref<GroupType[]>([]);
const campuses = ref<NamedRecord[]>([]);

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

/** Without the right to manage types, those of visible groups are known. */
async function loadTypes(): Promise<GroupType[]> {
  if (session.has("group.type.manage"))
    return result(api.GET("/api/group-types"));
  if (!session.has("group.read")) return [];
  const visible: Group[] = await result(api.GET("/api/groups"));
  return [
    ...new Map(visible.map(({ type }) => [type.id, type] as const)).values(),
  ];
}

async function load() {
  groups.value = await result(api.GET("/api/offers"));
}
if (permitted.value)
  void run(async () => {
    const [directory, known] = await Promise.all([
      result(api.GET("/api/directory")),
      loadTypes(),
      load(),
    ]);
    campuses.value = directory.campuses;
    types.value = known.filter(({ purpose }) => purpose === "OFFER");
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
    <section
      v-for="group in groups"
      :key="group.id"
      class="panel toolbar"
      :aria-label="group.name"
    >
      <div>
        <h2>{{ group.name }}</h2>
        <p v-if="group.offer" class="muted">
          {{ formatDayRange(group.offer.startsOn, group.offer.endsOn) }} ·
          {{ $t("offers.deadline") }}: {{ formatDay(group.offer.deadline) }} ·
          {{ $t("offers.capacity") }}: {{ group.offer.capacity }}
        </p>
        <p v-else class="muted">{{ $t("offers.notConfigured") }}</p>
      </div>
      <q-btn
        v-if="!session.readOnly"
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

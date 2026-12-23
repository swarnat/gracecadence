<script setup lang="ts">
import { computed, ref } from "vue";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import OfferDialog from "../components/OfferDialog.vue";
import PageHeading from "../components/PageHeading.vue";
import { formatDay, formatDayRange } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";
import type { OfferGroup } from "../types";

const session = useSession();
const { run, error, busy, notice } = useTask();
const permitted = computed(() => session.has("registration.manage"));
const groups = ref<OfferGroup[]>([]);
const editing = ref<OfferGroup>();

async function load() {
  groups.value = await result(api.GET("/api/offers"));
}
if (permitted.value) void run(load);
</script>

<template>
  <PageHeading :title="$t('offers.title')" :summary="$t('offers.summary')" />
  <p v-if="!permitted" class="error" role="alert">
    {{ $t("offers.forbidden") }}
  </p>
  <div v-else class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <p v-if="!groups.length && !busy && !error" class="panel muted">
      {{ $t("offers.empty") }}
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
  <OfferDialog v-model="editing" @saved="run(load, 'common.saved')" />
</template>

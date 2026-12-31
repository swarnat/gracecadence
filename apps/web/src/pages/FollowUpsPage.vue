<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import ContactRequestDialog from "../components/followups/ContactRequestDialog.vue";
import FollowUpDialog from "../components/followups/FollowUpDialog.vue";
import FollowUpEntries from "../components/followups/FollowUpEntries.vue";
import PageHeading from "../components/PageHeading.vue";
import { useSession } from "../session";
import type { FollowUpsFilter } from "../types";

const route = useRoute();
const session = useSession();
const manages = computed(() => session.has("followup.manage"));
const views = computed((): FollowUpsFilter["view"][] => [
  "OWN",
  ...(manages.value ? (["UNASSIGNED"] as const) : []),
  ...(manages.value || session.has("followup.read") ? (["ALL"] as const) : []),
]);
const view = ref<FollowUpsFilter["view"]>("OWN");
// A notification about a task without a responsible person links to them.
watch(
  () => route.query.ansicht,
  (wanted) => {
    if (wanted === "offen" && manages.value) view.value = "UNASSIGNED";
  },
  { immediate: true },
);
const state = ref<"OPEN" | "DONE">("OPEN");
const filter = computed(() => ({ view: view.value, state: state.value }));
const adding = ref<"followUp" | "contact">();
const saved = ref<{ message: string }>();
function added(message: string) {
  adding.value = undefined;
  saved.value = { message };
}
</script>

<template>
  <PageHeading
    :title="$t('followUps.title')"
    :summary="$t('followUps.summary')"
  >
    <template v-if="manages && !session.readOnly">
      <q-btn
        flat
        no-caps
        :label="$t('contact.record')"
        @click="adding = 'contact'"
      />
      <q-btn
        color="primary"
        no-caps
        :label="$t('followUps.new')"
        @click="adding = 'followUp'"
      />
    </template>
  </PageHeading>
  <section class="panel stack">
    <div class="fields">
      <label v-if="views.length > 1" class="field"
        >{{ $t("followUps.view") }}
        <select v-model="view">
          <option v-for="key in views" :key="key" :value="key">
            {{ $t("followUps.views." + key) }}
          </option>
        </select>
      </label>
      <label v-if="view !== 'UNASSIGNED'" class="field"
        >{{ $t("followUps.state") }}
        <select v-model="state">
          <option value="OPEN">{{ $t("followUps.states.OPEN") }}</option>
          <option value="DONE">{{ $t("followUps.states.DONE") }}</option>
        </select>
      </label>
    </div>
    <FollowUpEntries
      :saved="saved"
      :filter="view === 'UNASSIGNED' ? { view } : filter"
    />
  </section>
  <ContactRequestDialog
    v-if="adding === 'contact'"
    @saved="added('contact.recorded')"
    @close="adding = undefined"
  />
  <FollowUpDialog
    v-else-if="adding"
    @saved="added('common.saved')"
    @close="adding = undefined"
  />
</template>

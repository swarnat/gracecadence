<script setup lang="ts">
import { ref } from "vue";
import { useSession } from "../../session";
import FollowUpDialog from "../followups/FollowUpDialog.vue";
import FollowUpEntries from "../followups/FollowUpEntries.vue";

/** What was done for the person and what is still open. */
defineProps<{ personId: string; archived: boolean }>();
const session = useSession();
const adding = ref(false);
const saved = ref<{ message: string }>();
function added() {
  adding.value = false;
  saved.value = { message: "common.saved" };
}
</script>

<template>
  <section class="panel stack" :aria-label="$t('followUps.history')">
    <div class="toolbar">
      <h2>{{ $t("followUps.history") }}</h2>
      <q-btn
        v-if="session.has('followup.manage') && !session.readOnly && !archived"
        flat
        no-caps
        color="primary"
        :label="$t('followUps.new')"
        @click="adding = true"
      />
    </div>
    <FollowUpEntries :filter="{ personId }" :saved="saved" />
    <FollowUpDialog
      v-if="adding"
      :person-id="personId"
      @saved="added"
      @close="adding = false"
    />
  </section>
</template>

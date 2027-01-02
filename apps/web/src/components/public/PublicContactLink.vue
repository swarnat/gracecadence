<script setup lang="ts">
import { computed } from "vue";
import { contactAbout } from "../../public-areas";
import { usePublicFrame } from "../../public-frame";
import type { PublicProfile } from "../../types";

/** Leads to the contact form, as long as the parish has switched it on. */
defineProps<{ contact: PublicProfile["contact"] }>();
const frame = usePublicFrame();
const open = computed(() => frame.value?.areas.includes("contact"));
</script>

<template>
  <div v-if="contact && open" class="actions">
    <span v-if="contact.name">{{
      $t("publicPages.groups.contactPerson", { name: contact.name })
    }}</span>
    <q-btn
      outline
      no-caps
      color="primary"
      :to="contactAbout(contact.groupId)"
      :label="$t('publicPages.groups.contact')"
    />
  </div>
</template>

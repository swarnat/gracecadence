<script setup lang="ts">
import { useSession } from "../session";
import type { OfferRegistration } from "../types";

/** Tells the staff about a submission that was sent without an account. */
defineProps<{ registration: OfferRegistration }>();
const session = useSession();
</script>

<template>
  <p v-if="registration.guest" class="muted">
    {{ $t("guest.notice") }}
    <template v-if="registration.possibleDuplicates.length">
      · {{ $t("guest.duplicates") }}
      <template
        v-for="(person, index) in registration.possibleDuplicates"
        :key="person.id"
        >{{ index ? ", " : "" }}
        <RouterLink
          v-if="session.has('person.read')"
          :to="'/personen/' + person.id"
          >{{ person.firstName }} {{ person.lastName }}</RouterLink
        ><template v-else
          >{{ person.firstName }} {{ person.lastName }}</template
        ></template
      >
    </template>
  </p>
</template>

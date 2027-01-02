<script setup lang="ts">
import { formatPeriod } from "../../date";
import type { PublicEvent } from "../../types";

/** Time and place as anybody sees them. */
defineProps<{ event: Pick<PublicEvent, "startsAt" | "endsAt" | "venue"> }>();
</script>

<template>
  <dl class="gp-dl">
    <div>
      <dt>{{ $t("publicPages.events.when") }}</dt>
      <dd>{{ formatPeriod(event.startsAt, event.endsAt) }}</dd>
    </div>
    <div>
      <dt>{{ $t("publicPages.events.where") }}</dt>
      <dd>
        {{
          [event.venue.name, event.venue.room, event.venue.address]
            .filter(Boolean)
            .join(" · ")
        }}
      </dd>
    </div>
  </dl>
</template>

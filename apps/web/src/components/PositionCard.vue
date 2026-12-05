<script setup lang="ts">
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { computed } from "vue";
import { dateTime } from "../date";
import { positionHistory } from "../position-history";
const props = defineProps<{
  position: z.infer<typeof dto.position>;
  writable: boolean;
  history?: boolean;
}>();
defineEmits<{ request: []; withdraw: [] }>();
const entries = computed(() => positionHistory(props.position));
</script>

<template>
  <div
    class="position-card gp-slot"
    :class="position.state === 'OPEN' ? 'open gp-slot--open' : undefined"
  >
    <div class="toolbar gp-slot__head">
      <strong>{{ $t("service.position", { number: position.number }) }}</strong>
      <span class="pill" :class="position.state">{{
        $t("state." + position.state)
      }}</span>
    </div>
    <p v-if="position.state !== 'OPEN' && position.attempts.length">
      {{ position.attempts.at(-1)?.person.firstName }}
      {{ position.attempts.at(-1)?.person.lastName }}
    </p>
    <q-btn
      v-if="writable && position.state === 'OPEN'"
      class="gp-btn--block"
      outline
      no-caps
      color="primary"
      :label="
        $t(position.attempts.length ? 'service.replacement' : 'service.request')
      "
      @click="$emit('request')"
    />
    <q-btn
      v-if="
        writable &&
        ['REQUESTED', 'ACCEPTED', 'SWAP_PENDING', 'RECONFIRM_PENDING'].includes(
          position.state,
        )
      "
      class="gp-btn--block"
      outline
      no-caps
      color="primary"
      label="Einteilung zurückziehen"
      @click="$emit('withdraw')"
    />
    <details v-if="history && position.attempts.length">
      <summary>{{ $t("common.history") }}</summary>
      <ul>
        <li v-for="entry in entries" :key="entry.id">
          {{
            [
              dateTime(entry.at),
              entry.person &&
                `${entry.person.firstName} ${entry.person.lastName}`,
              $t(entry.label),
            ]
              .filter(Boolean)
              .join(" · ")
          }}
        </li>
      </ul>
    </details>
  </div>
</template>

<style scoped>
.position-card {
  min-width: 155px;
}
.position-card details {
  font-size: 0.88rem;
}
.position-card summary {
  cursor: pointer;
}
.position-card ul {
  padding-left: 18px;
  margin-bottom: 0;
}
</style>

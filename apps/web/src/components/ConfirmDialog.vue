<script setup lang="ts">
import { computed } from "vue";
import { useConfirmRequest } from "../confirm";
import FormActions from "./FormActions.vue";

const { pending, answer } = useConfirmRequest();
const open = computed({
  get: () => !!pending.value,
  set: (value) => {
    if (!value) answer(false);
  },
});
</script>

<template>
  <q-dialog v-model="open">
    <div
      v-if="pending"
      class="gp-dialog confirm-dialog"
      role="alertdialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-message"
    >
      <h2 id="confirm-title" class="gp-dialog__title">{{ pending.title }}</h2>
      <p id="confirm-message">{{ pending.message }}</p>
      <FormActions
        class="gp-dialog__actions"
        :label="pending.action"
        :danger="pending.danger"
        :cancel-label="pending.cancel"
        cancelable
        submit-type="button"
        @cancel="answer(false)"
        @submit="answer(true)"
      />
    </div>
  </q-dialog>
</template>

<style scoped>
.confirm-dialog {
  width: min(480px, 100%);
}
.confirm-dialog p {
  margin: 0;
}
</style>

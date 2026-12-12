<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import AuditHistory from "../../components/AuditHistory.vue";
import Feedback from "../../components/Feedback.vue";
import { useTask } from "../../task";
import type { AuditEntry } from "../../types";

const { run, error, busy } = useTask();
const audit = ref<AuditEntry[]>();
function show() {
  return run(async () => {
    audit.value = await result(api.GET("/api/admin/audit"));
  });
}
</script>

<template>
  <Feedback :error="error" :busy="busy" />
  <div>
    <q-btn
      outline
      no-caps
      color="primary"
      :label="$t('admin.show')"
      @click="show"
    />
  </div>
  <AuditHistory v-if="audit" :entries="audit" />
</template>

<script setup lang="ts">
import { ref } from "vue";
import { api, result } from "../../api";
import EmbedCode from "../../components/public/EmbedCode.vue";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import IconButton from "../../components/IconButton.vue";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { EmbedOrigin } from "../../types";
import { active, useAdminStore } from "./store";

const session = useSession();
const store = useAdminStore();
const { run, busy, error, notice } = useTask();
const origins = ref<EmbedOrigin[]>();
const website = ref("");

async function load() {
  origins.value = await result(api.GET("/api/admin/embed-origins"));
}
void run(async () => {
  await store.ensure("campuses");
  await load();
});
const allow = () =>
  run(async () => {
    await result(
      api.POST("/api/admin/embed-origins", {
        body: { website: website.value.trim() },
      }),
    );
    website.value = "";
    await load();
  }, "common.saved");
const block = (id: string) =>
  run(async () => {
    await result(
      api.DELETE("/api/admin/embed-origins/{id}", {
        params: { path: { id } },
      }),
    );
    await load();
  }, "common.saved");
</script>

<template>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <section class="stack" aria-labelledby="embed-origins">
    <h3 id="embed-origins">{{ $t("embedding.allowed") }}</h3>
    <p v-if="origins && !origins.length" class="muted">
      {{ $t("embedding.none") }}
    </p>
    <div v-for="{ id, origin } in origins" :key="id" class="toolbar">
      <span>{{ origin }}</span>
      <IconButton
        v-if="!session.readOnly"
        icon="remove"
        :label="$t('embedding.block', { origin })"
        :disable="busy"
        @click="block(id)"
      />
    </div>
    <form v-if="!session.readOnly" class="stack" @submit.prevent="allow">
      <label class="field"
        >{{ $t("embedding.website") }}
        <input
          v-model="website"
          type="url"
          required
          maxlength="300"
          aria-describedby="website-hint"
        />
      </label>
      <p id="website-hint" class="hint">{{ $t("embedding.websiteHint") }}</p>
      <FormActions :label="$t('embedding.allow')" :busy="busy" outline />
    </form>
  </section>
  <EmbedCode :campuses="active(store.names.campuses)" />
</template>

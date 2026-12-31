<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import ImageLibrary from "../components/images/ImageLibrary.vue";
import PageHeading from "../components/PageHeading.vue";
import SearchSelect from "../components/SearchSelect.vue";
import { useTask } from "../task";
import type { ImageGroupOption } from "../types";

/** The image folders of all groups whose images the person may see. */
const route = useRoute();
const router = useRouter();
const { run, busy, error } = useTask();
const groups = ref<ImageGroupOption[]>();

const text = (value: unknown) => (typeof value === "string" ? value : "");
const show = (gruppe: string, ordner = "") =>
  router.replace({ query: { gruppe, ordner: ordner || undefined } });
/** The address names what is shown, so links and reloading lead there. */
const groupId = computed({
  get: () => text(route.query.gruppe),
  set: (id) => void show(id),
});
const folderId = computed({
  get: () => text(route.query.ordner),
  set: (id) => void show(groupId.value, id),
});

void run(async () => {
  groups.value = await result(api.GET("/api/images/groups"));
  const [first] = groups.value;
  if (!groupId.value && first) await show(first.id);
});
</script>

<template>
  <PageHeading :title="$t('images.title')" :summary="$t('images.summary')">
    <template #breadcrumb>
      <RouterLink to="/beitraege">{{ $t("posts.title") }}</RouterLink>
    </template>
  </PageHeading>
  <div class="stack">
    <Feedback :error="error" :busy="busy" />
    <div v-if="groups?.length" class="panel fields">
      <SearchSelect
        v-model="groupId"
        :label="$t('images.group')"
        :choices="groups"
      />
    </div>
    <p v-else-if="groups && !groupId" class="muted">
      {{ $t("images.noGroups") }}
    </p>
    <div v-if="groupId" class="panel">
      <ImageLibrary v-model:folder-id="folderId" :group-id="groupId" />
    </div>
  </div>
</template>

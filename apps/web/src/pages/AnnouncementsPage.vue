<script setup lang="ts">
import { announcementPermissions } from "@gemeinde/contracts/access";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { selectAnnouncements } from "../announcement-selection";
import { api, result } from "../api";
import AnnouncementUpload from "../components/AnnouncementUpload.vue";
import AnnouncementVideo from "../components/AnnouncementVideo.vue";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import { useConfirm } from "../confirm";
import { berlinDay, formatDay } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";
import type { AnnouncementItem } from "../types";

const session = useSession();
const { t } = useI18n();
const confirm = useConfirm();
const { run, error, busy, notice } = useTask();
const permitted = computed(() => session.canAny(announcementPermissions));
const canManage = computed(
  () => session.can("announcement.manage") && !session.readOnly,
);
const canDownload = computed(
  () => session.can("announcement.download") && !session.readOnly,
);
const items = ref<AnnouncementItem[]>([]);
const known = ref(new Set<string>());
const chosen = ref(new Set<string>());
/** Chosen images in list order, which is also their order in the video. */
const chosenIds = computed(() =>
  items.value.map(({ id }) => id).filter((id) => chosen.value.has(id)),
);

async function load() {
  items.value = await result(api.GET("/api/announcements"));
  const selection = selectAnnouncements(
    items.value,
    { known: known.value, chosen: chosen.value },
    berlinDay(),
  );
  known.value = selection.known;
  chosen.value = selection.chosen;
}

async function remove(item: AnnouncementItem) {
  const confirmed = await confirm({
    title: t("announcements.confirmDelete"),
    message: t("announcements.deleteConsequence", { name: item.fileName }),
    action: t("announcements.delete"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.DELETE("/api/announcements/{id}", {
        params: { path: { id: item.id } },
      }),
    );
    await load();
  }, "announcements.deleted");
}

if (permitted.value) void run(load);
</script>

<template>
  <PageHeading :title="$t('announcements.title')" />
  <p v-if="!permitted" class="error" role="alert">
    {{ $t("announcements.forbidden") }}
  </p>
  <div v-else class="stack">
    <AnnouncementUpload v-if="canManage" @uploaded="run(load)" />
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <section
      v-if="items.length"
      class="panel stack"
      aria-labelledby="announcement-list"
    >
      <h2 id="announcement-list">{{ $t("announcements.list") }}</h2>
      <ul class="announcements">
        <li v-for="item in items" :key="item.id">
          <input
            v-if="canDownload"
            v-model="chosen"
            type="checkbox"
            :value="item.id"
            :aria-label="$t('announcements.include', { name: item.fileName })"
          />
          <img
            :src="'/api/announcements/' + item.id + '/image'"
            alt=""
            loading="lazy"
          />
          <div class="details">
            <strong>{{ item.fileName }}</strong>
            <span class="muted"
              >{{ $t("announcements.deleteOn") }}:
              {{ formatDay(item.deleteOn) }}</span
            >
          </div>
          <q-btn
            v-if="canManage"
            flat
            no-caps
            color="negative"
            :label="$t('announcements.delete')"
            :aria-label="
              $t('announcements.deleteLabel', { name: item.fileName })
            "
            :disable="busy"
            @click="remove(item)"
          />
        </li>
      </ul>
    </section>
    <p v-else-if="!busy" class="muted">{{ $t("announcements.empty") }}</p>
    <AnnouncementVideo v-if="canDownload" :announcement-ids="chosenIds" />
  </div>
</template>

<style scoped>
.announcements {
  display: grid;
  margin: 0;
  padding: 0;
  list-style: none;
}
.announcements li {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) 0;
  border-top: 1px solid var(--line);
}
.announcements img {
  width: 8rem;
  aspect-ratio: 16 / 9;
  object-fit: contain;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
}
.details {
  display: grid;
  flex: 1 1 8rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
h2 {
  margin: 0;
}
@media (max-width: 600px) {
  .announcements li {
    flex-wrap: wrap;
  }
  .announcements img {
    width: 5rem;
  }
  .announcements .q-btn {
    margin-left: auto;
  }
}
</style>

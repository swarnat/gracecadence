<script setup lang="ts">
import { ref } from "vue";
import { useRouter } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PageButtons from "../components/PageButtons.vue";
import PageHeading from "../components/PageHeading.vue";
import { dateTime } from "../date";
import { useOpenTasks } from "../open-tasks";
import { useSession } from "../session";
import { useTask } from "../task";
import type { Notification, NotificationPage } from "../types";

const router = useRouter();
const session = useSession();
const openTasks = useOpenTasks();
const { run, busy, error } = useTask();
const page = ref(1);
const list = ref<NotificationPage>();
async function load() {
  list.value = await result(
    api.GET("/api/notifications", {
      params: { query: { page: page.value } },
    }),
  );
}
function show(next: number) {
  page.value = next;
  return run(load);
}
const markAllRead = () =>
  run(async () => {
    await openTasks.markRead();
    await load();
  });
/** The page of the record opens even if marking fails. */
async function open({ id, path, readAt }: Notification) {
  if (!readAt && !session.readOnly) void openTasks.markRead([id]);
  await router.push(path);
}
void run(load);
</script>

<template>
  <PageHeading
    :title="$t('notifications.title')"
    :summary="$t('notifications.summary')"
  >
    <q-btn
      v-if="openTasks.notifications && !session.readOnly"
      flat
      no-caps
      :label="$t('notifications.markAllRead')"
      :disable="busy"
      @click="markAllRead"
    />
  </PageHeading>
  <section class="panel stack">
    <Feedback :error="error" :busy="busy" />
    <ul v-if="list?.notifications.length" class="list">
      <li v-for="item in list.notifications" :key="item.id">
        <a
          :href="item.path"
          :class="{ unread: !item.readAt }"
          @click.exact.prevent="open(item)"
        >
          <span v-if="!item.readAt" class="gp-badge">{{
            $t("notifications.new")
          }}</span>
          {{ item.title }}
          <small class="muted"
            >{{ item.detail }} · {{ dateTime(item.createdAt) }}</small
          >
        </a>
      </li>
    </ul>
    <p v-else-if="list && !busy" class="muted">
      {{ $t("notifications.empty") }}
    </p>
    <PageButtons
      v-if="list"
      :page="page"
      :has-more="list.hasMore"
      :busy="busy"
      @page="show"
    />
  </section>
</template>

<style scoped>
.list {
  list-style: none;
  margin: 0;
  padding: 0;
}
.list li + li {
  border-top: 1px solid var(--line);
}
.list a {
  color: var(--text);
  display: block;
  padding: var(--space-3) 0;
  text-decoration: none;
}
.list a:hover {
  color: var(--primary);
}
.list small {
  display: block;
}
.unread {
  font: var(--type-body-strong);
}
</style>

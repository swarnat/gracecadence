<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import { dateTime } from "../../date";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Post, PostAction, PostState } from "../../types";
import Feedback from "../Feedback.vue";
import RichTextView from "../rich-text/RichTextView.vue";
import PostDialog from "./PostDialog.vue";

/** One post with everything the reader may do with it. */
const props = defineProps<{ post: Post; level: "h2" | "h3" }>();
const emit = defineEmits<{ changed: [state: PostState]; deleted: [] }>();
const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error } = useTask();
const editing = ref(false);

const offers = (action: PostAction) =>
  !session.readOnly && props.post.actions.includes(action);
const request = () => ({
  params: { path: { id: props.post.id } },
  body: { revision: props.post.revision },
});
const publish = () =>
  run(async () => {
    await result(api.PATCH("/api/posts/{id}/publish", request()));
    emit("changed", "PUBLISHED");
  });
const archive = () =>
  run(async () => {
    await result(api.PATCH("/api/posts/{id}/archive", request()));
    emit("changed", "ARCHIVED");
  });
async function remove() {
  const { id, title } = props.post;
  const confirmed = await confirm({
    title: t("posts.confirmDelete"),
    message: t("posts.deleteConsequence", { title }),
    action: t("common.delete"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(api.DELETE("/api/posts/{id}", { params: { path: { id } } }));
    emit("deleted");
  });
}
function saved(state: PostState) {
  editing.value = false;
  emit("changed", state);
}
</script>

<template>
  <article class="panel stack" :aria-label="post.title">
    <header>
      <component :is="level">
        <RouterLink :to="'/beitraege/' + post.id">{{ post.title }}</RouterLink>
        <span v-if="post.state !== 'PUBLISHED'" class="gp-badge">{{
          $t("posts.states." + post.state)
        }}</span>
      </component>
      <p class="small muted">
        {{ post.group.name }}
        <template v-if="post.publishedAt">
          · {{ dateTime(post.publishedAt) }}</template
        >
        <template v-if="post.publishAt">
          ·
          {{
            $t("posts.scheduledFor", { at: dateTime(post.publishAt) })
          }}</template
        >
        <template v-if="post.author">
          · {{ $t("posts.by", { name: post.author }) }}</template
        >
        <template v-if="post.editedAt">
          ·
          {{ $t("posts.editedAt", { at: dateTime(post.editedAt) }) }}</template
        >
      </p>
      <p v-if="post.roles.length" class="small muted">
        {{
          $t("posts.only", {
            roles: post.roles.map(({ name }) => name).join(", "),
          })
        }}
      </p>
    </header>
    <RichTextView :text="post.text" />
    <Feedback :error="error" :busy="busy" />
    <div v-if="post.actions.length && !session.readOnly" class="actions">
      <q-btn
        v-if="offers('delete')"
        flat
        no-caps
        color="negative"
        :label="$t('common.delete')"
        :aria-label="$t('posts.deleteNamed', { title: post.title })"
        :disable="busy"
        @click="remove"
      />
      <q-btn
        v-if="offers('archive')"
        flat
        no-caps
        :label="$t('common.archive')"
        :aria-label="$t('posts.archiveNamed', { title: post.title })"
        :disable="busy"
        @click="archive"
      />
      <q-btn
        v-if="offers('edit')"
        flat
        no-caps
        :label="$t('common.edit')"
        :aria-label="$t('posts.editNamed', { title: post.title })"
        :disable="busy"
        @click="editing = true"
      />
      <q-btn
        v-if="offers('publish')"
        outline
        no-caps
        color="primary"
        :label="$t('posts.publish')"
        :aria-label="$t('posts.publishNamed', { title: post.title })"
        :disable="busy"
        @click="publish"
      />
    </div>
    <PostDialog
      v-if="editing"
      :post="post"
      @saved="saved"
      @close="editing = false"
    />
  </article>
</template>

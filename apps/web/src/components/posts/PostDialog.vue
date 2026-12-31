<script setup lang="ts">
import {
  isEmptyRichText,
  paragraphs,
  type RichText,
} from "@gemeinde/contracts/rich-text";
import {
  computed,
  defineAsyncComponent,
  reactive,
  ref,
  shallowRef,
  watch,
} from "vue";
import { api, result } from "../../api";
import { useTask } from "../../task";
import type { Post, PostGroup, PostState } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import SearchSelect from "../SearchSelect.vue";

const RichTextEditor = defineAsyncComponent(
  () => import("../rich-text/RichTextEditor.vue"),
);

/** Writes a new post or changes one. */
const props = defineProps<{
  post?: Post;
  /** Preselected group of a new post. */
  groupId?: string;
}>();
const emit = defineEmits<{ saved: [state: PostState]; close: [] }>();
const { run, busy, error } = useTask();

const draft = reactive({
  title: props.post?.title ?? "",
  roleIds: props.post?.roles.map(({ id }) => id) ?? [],
});
const text = shallowRef<RichText>(props.post?.text ?? paragraphs(""));
const groupId = ref(props.post?.group.id ?? props.groupId ?? "");
/** What the server has; a new post exists there after its first saving. */
const stored = ref(
  props.post && { id: props.post.id, revision: props.post.revision },
);
const groups = ref<PostGroup[]>();
const group = computed(() =>
  groups.value?.find(({ id }) => id === groupId.value),
);
const published = computed(() => props.post?.state === "PUBLISHED");
const canPublish = computed(
  () => !published.value && !!group.value?.canPublish,
);
const mainLabel = computed(() => {
  if (published.value) return "common.save";
  return canPublish.value ? "posts.publish" : "posts.saveDraft";
});

void run(async () => {
  groups.value = await result(api.GET("/api/posts/groups"));
  if (!groupId.value) groupId.value = groups.value[0]?.id ?? "";
});
/** Groups of another type have other roles. */
watch(group, (chosen) => {
  if (chosen)
    draft.roleIds = draft.roleIds.filter((id) =>
      chosen.roles.some((role) => role.id === id),
    );
});

async function store() {
  const body = { ...draft, text: text.value };
  const known = stored.value;
  if (!known) {
    const { id } = await result(
      api.POST("/api/posts", { body: { ...body, groupId: groupId.value } }),
    );
    return { id, revision: 0 };
  }
  await result(
    api.PATCH("/api/posts/{id}", {
      params: { path: { id: known.id } },
      body: { ...body, revision: known.revision },
    }),
  );
  return { id: known.id, revision: known.revision + 1 };
}
function save(event: Event) {
  const asDraft =
    event instanceof SubmitEvent &&
    event.submitter?.hasAttribute("data-save-draft");
  return run(async () => {
    const { id, revision } = (stored.value = await store());
    if (canPublish.value && !asDraft) {
      await result(
        api.PATCH("/api/posts/{id}/publish", {
          params: { path: { id } },
          body: { revision },
        }),
      );
      emit("saved", "PUBLISHED");
    } else emit("saved", props.post?.state ?? "DRAFT");
  });
}
</script>

<template>
  <FormDialog :busy="busy" model-value @update:model-value="emit('close')">
    <q-card class="dialog-panel dialog-panel--wide">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(post ? "posts.edit" : "posts.new") }}</h2>
        <Feedback :error="error" :busy="busy" />
        <p v-if="groups && !group" class="muted">{{ $t("posts.noGroups") }}</p>
        <template v-else-if="groups && group">
          <SearchSelect
            v-if="!stored"
            v-model="groupId"
            :label="$t('posts.group')"
            :choices="groups"
          />
          <p v-else class="muted">{{ group.name }}</p>
          <label class="field"
            >{{ $t("posts.name") }}
            <input v-model="draft.title" maxlength="150" required
          /></label>
          <RichTextEditor
            v-model="text"
            :label="$t('posts.text')"
            :image-group-id="group.id"
          />
          <fieldset v-if="group.roles.length > 1" class="roles">
            <legend>{{ $t("posts.roles") }}</legend>
            <label v-for="role in group.roles" :key="role.id" class="check">
              <input v-model="draft.roleIds" type="checkbox" :value="role.id" />
              {{ role.name }}
            </label>
            <small class="muted">{{ $t("posts.rolesHint") }}</small>
          </fieldset>
        </template>
        <FormActions
          :label="$t(mainLabel)"
          :busy="busy"
          :disabled="!group || isEmptyRichText(text)"
          cancelable
          @cancel="emit('close')"
        >
          <q-btn
            v-if="canPublish"
            type="submit"
            data-save-draft
            outline
            no-caps
            color="primary"
            :label="$t('posts.saveDraft')"
            :disable="busy || isEmptyRichText(text)"
          />
        </FormActions>
      </form>
    </q-card>
  </FormDialog>
</template>

<style scoped>
.roles {
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-3);
}
</style>

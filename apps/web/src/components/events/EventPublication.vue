<script setup lang="ts">
import { computed, ref } from "vue";
import { api, result } from "../../api";
import { publicAreas } from "../../public-areas";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type {
  EventDetail,
  EventPublication,
  PublicationText,
  SeriesScope,
} from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import PublicEventFacts from "../public/PublicEventFacts.vue";
import PublicLink from "../public/PublicLink.vue";
import PublicLinksHint from "../public/PublicLinksHint.vue";
import SeriesScopeSelect from "../SeriesScopeSelect.vue";

/** What the public sees of an event; only for people who may decide it. */
const props = defineProps<{ event: EventDetail }>();
const emit = defineEmits<{ saved: [] }>();
const session = useSession();
const { run, busy, error, notice } = useTask();
const params = { path: { id: props.event.id } };
const publication = ref<EventPublication>();
const dialog = ref<"publish" | "withdraw">();
const open = computed({
  get: () => dialog.value !== undefined,
  set: (value) => {
    if (!value) dialog.value = undefined;
  },
});
const draft = ref({ title: "", description: "" });
const scope = ref<SeriesScope>("single");
const published = computed(() => publication.value?.published);
const text = computed((): PublicationText => {
  const title = draft.value.title.trim();
  return { title: title || null, description: draft.value.description.trim() };
});

async function load() {
  publication.value = await result(
    api.GET("/api/events/{id}/publication", { params }),
  );
}
void run(load);

function start(kind: "publish" | "withdraw") {
  const { title, description } = published.value ??
    publication.value?.series ?? { title: null, description: "" };
  draft.value = { title: title ?? "", description };
  // Without a publication of its own only the series is left to withdraw.
  scope.value =
    kind === "withdraw" && !published.value ? "following" : "single";
  dialog.value = kind;
}
const save = () =>
  run(async () => {
    await result(
      dialog.value === "publish"
        ? api.PUT("/api/events/{id}/publication", {
            params,
            body: { ...text.value, scope: scope.value },
          })
        : api.POST("/api/events/{id}/publication/withdraw", {
            params,
            body: { scope: scope.value },
          }),
    );
    dialog.value = undefined;
    await load();
    emit("saved");
  }, "common.saved");
</script>

<template>
  <section
    class="panel stack"
    :aria-label="$t('publicPages.publication.title')"
  >
    <div class="toolbar">
      <h2>{{ $t("publicPages.publication.title") }}</h2>
      <div v-if="publication && !session.readOnly" class="actions">
        <q-btn
          v-if="published || publication.series"
          flat
          no-caps
          color="primary"
          :label="$t('publicPages.publication.withdraw')"
          @click="start('withdraw')"
        />
        <q-btn
          :outline="!!published"
          no-caps
          color="primary"
          :label="
            $t('publicPages.publication.' + (published ? 'edit' : 'publish'))
          "
          @click="start('publish')"
        />
      </div>
    </div>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <template v-if="publication">
      <p class="muted">
        {{
          $t(
            "publicPages.publication." +
              (published ? "published" : "unpublished"),
          )
        }}
        {{ publication.series ? $t("publicPages.publication.series") : "" }}
      </p>
      <PublicLink
        v-if="published"
        page
        :href="publicAreas.events + '/' + event.id"
      />
      <PublicLinksHint />
    </template>
  </section>
  <FormDialog v-model="open" :busy="busy">
    <q-card v-if="dialog" class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t("publicPages.publication." + dialog) }}</h2>
        <Feedback :error="error" />
        <template v-if="dialog === 'publish'">
          <label class="field"
            >{{ $t("publicPages.publication.ownTitle") }}
            <input
              v-model="draft.title"
              maxlength="150"
              :placeholder="event.appointment.title"
            />
            <span class="muted">{{
              $t("publicPages.publication.ownTitleHint")
            }}</span>
          </label>
          <label class="field"
            >{{ $t("publicPages.publication.description") }}
            <textarea v-model="draft.description" rows="5" maxlength="4000" />
          </label>
        </template>
        <p v-else>{{ $t("publicPages.publication.withdrawMessage") }}</p>
        <template v-if="event.appointment.seriesId">
          <SeriesScopeSelect
            v-model="scope"
            :label="$t('publicPages.publication.scope')"
          />
          <p v-if="dialog === 'publish'" class="muted">
            {{ $t("publicPages.publication.scopeHint") }}
          </p>
        </template>
        <section
          v-if="dialog === 'publish'"
          class="stack"
          :aria-label="$t('publicPages.publication.preview')"
        >
          <h3>{{ $t("publicPages.publication.preview") }}</h3>
          <p>
            <strong>{{ text.title ?? event.appointment.title }}</strong>
          </p>
          <p v-if="text.description" class="description">
            {{ text.description }}
          </p>
          <PublicEventFacts :event="event.appointment" />
          <p class="muted">{{ $t("publicPages.publication.previewHint") }}</p>
        </section>
        <FormActions
          cancelable
          :busy="busy"
          :danger="dialog === 'withdraw'"
          :label="$t('publicPages.publication.' + dialog)"
          @cancel="open = false"
        />
      </form>
    </q-card>
  </FormDialog>
</template>

<style scoped>
.description {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
</style>

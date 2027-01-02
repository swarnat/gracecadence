<script setup lang="ts">
import { computed, ref } from "vue";
import { api, result } from "../../api";
import { personChoices } from "../../option-search";
import { useTask } from "../../task";
import type { GroupPublication, PersonLabel } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";
import FormDialog from "../FormDialog.vue";
import ImagePicker from "../images/ImagePicker.vue";
import ImageThumbnail from "../images/ImageThumbnail.vue";
import PublicGroupFacts from "../public/PublicGroupFacts.vue";
import SearchSelect from "../SearchSelect.vue";

/** Edits what the public sees of a group; of an offer only image and contact. */
const props = defineProps<{
  groupId: string;
  /** Name that the preview shows. */
  name: string;
  offer: boolean;
  publication: GroupPublication;
}>();
const emit = defineEmits<{ saved: []; close: [] }>();
const { run, busy, error } = useTask();
const { publication } = props;
const draft = ref({
  description: publication.description,
  meetingTimes: publication.meetingTimes,
  image: publication.image,
  alt: publication.image?.alt ?? "",
  personId: publication.contact?.person.id ?? null,
  nameVisible: publication.contact?.nameVisible ?? false,
});
const people = ref<PersonLabel[]>([]);
const choosing = ref(false);
const open = computed({
  get: () => true,
  set: () => {
    emit("close");
  },
});
const contacts = computed(() => {
  const present = publication.contact?.person;
  const missing =
    present && !people.value.some(({ id }) => id === present.id)
      ? [present]
      : [];
  return personChoices([...missing, ...people.value]);
});
const contactName = computed(
  () =>
    draft.value.nameVisible &&
    contacts.value.find(({ id }) => id === draft.value.personId)?.name,
);
void run(async () => {
  people.value = await result(api.GET("/api/follow-ups/assignees"));
});

const save = () =>
  run(async () => {
    const { description, meetingTimes, image, alt, personId, nameVisible } =
      draft.value;
    await result(
      api.PUT("/api/groups/{id}/publication", {
        params: { path: { id: props.groupId } },
        body: {
          revision: publication.revision,
          published: !props.offer,
          description,
          meetingTimes,
          image: image && { id: image.id, alt },
          contact: personId ? { personId, nameVisible } : null,
        },
      }),
    );
    emit("saved");
  });
</script>

<template>
  <FormDialog v-model="open" :busy="busy">
    <q-card class="dialog-panel">
      <form class="stack" @submit.prevent="save">
        <h2>
          {{
            $t(
              offer
                ? "publicPages.groups.profile"
                : "publicPages.groups.publishTitle",
            )
          }}
        </h2>
        <Feedback :error="error" />
        <template v-if="!offer">
          <label class="field"
            >{{ $t("publicPages.publication.description") }}
            <textarea v-model="draft.description" rows="5" maxlength="4000" />
          </label>
          <label class="field"
            >{{ $t("publicPages.groups.meetingTimes") }}
            <input v-model="draft.meetingTimes" maxlength="300" />
            <span class="muted">{{
              $t("publicPages.groups.meetingTimesHint")
            }}</span>
          </label>
        </template>
        <fieldset class="stack">
          <legend>{{ $t("publicPages.groups.image") }}</legend>
          <div v-if="draft.image" class="thumbnail">
            <ImageThumbnail :image="draft.image" />
          </div>
          <div class="actions">
            <q-btn
              outline
              no-caps
              color="primary"
              :label="$t('publicPages.groups.chooseImage')"
              @click="choosing = true"
            />
            <q-btn
              v-if="draft.image"
              flat
              no-caps
              :label="$t('publicPages.groups.removeImage')"
              @click="draft.image = null"
            />
          </div>
          <label v-if="draft.image" class="field"
            >{{ $t("publicPages.groups.alt") }}
            <input v-model="draft.alt" maxlength="300" required />
            <span class="muted">{{ $t("publicPages.groups.altHint") }}</span>
          </label>
        </fieldset>
        <SearchSelect
          v-model="draft.personId"
          :label="$t('publicPages.groups.person')"
          :choices="[
            { id: null, name: $t('publicPages.groups.noPerson') },
            ...contacts,
          ]"
        />
        <template v-if="draft.personId">
          <label class="check"
            ><input v-model="draft.nameVisible" type="checkbox" />
            {{ $t("publicPages.groups.nameVisible") }}</label
          >
          <p class="muted">{{ $t("publicPages.groups.personHint") }}</p>
        </template>
        <section
          v-if="!offer"
          class="stack"
          :aria-label="$t('publicPages.publication.preview')"
        >
          <h3>{{ $t("publicPages.publication.preview") }}</h3>
          <p>
            <strong>{{ name }}</strong>
          </p>
          <p v-if="draft.description" class="description">
            {{ draft.description }}
          </p>
          <PublicGroupFacts
            :group="{ campus: null, meetingTimes: draft.meetingTimes }"
          />
          <p v-if="contactName">
            {{ $t("publicPages.groups.contactPerson", { name: contactName }) }}
          </p>
          <p class="muted">{{ $t("publicPages.groups.previewHint") }}</p>
        </section>
        <FormActions
          cancelable
          :busy="busy"
          :label="$t(offer ? 'common.save' : 'publicPages.publication.publish')"
          @cancel="emit('close')"
        />
      </form>
    </q-card>
  </FormDialog>
  <ImagePicker
    v-if="choosing"
    single
    :group-id="groupId"
    @close="choosing = false"
    @choose="
      ([image]) => {
        if (image) draft.image = { ...image, alt: '' };
        choosing = false;
      }
    "
  />
</template>

<style scoped>
.description {
  white-space: pre-line;
  overflow-wrap: anywhere;
}
.thumbnail {
  max-width: 16rem;
}
</style>

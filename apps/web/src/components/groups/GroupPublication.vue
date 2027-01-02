<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import { publicGroup } from "../../public-areas";
import { usePublicFrame } from "../../public-frame";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Group, GroupPublication } from "../../types";
import Feedback from "../Feedback.vue";
import PublicLink from "../public/PublicLink.vue";
import PublicLinksHint from "../public/PublicLinksHint.vue";
import GroupPublicationDialog from "./GroupPublicationDialog.vue";

/** What the public sees of a group; only for people who may decide it. */
const props = defineProps<{
  group: Pick<Group, "id" | "name" | "state">;
  /** Whether the group is published through its offer. */
  offer?: boolean;
}>();
const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const frame = usePublicFrame();
const { run, busy, error, notice } = useTask();
const params = { path: { id: props.group.id } };
const publication = ref<GroupPublication>();
const editing = ref(false);
const active = computed(() => props.group.state === "ACTIVE");
const visible = computed(() => active.value && publication.value?.published);
const title = computed(() =>
  props.offer ? "publicPages.groups.profile" : "publicPages.publication.title",
);
const status = computed(() => {
  if (!active.value) return "needsActive";
  return visible.value ? "published" : "unpublished";
});
const action = computed(() =>
  props.offer || visible.value
    ? "publicPages.publication.edit"
    : "publicPages.publication.publish",
);
/** Why nobody finds the button to get in touch, or who gets the requests. */
const contactNote = computed(() => {
  const contact = publication.value?.contact;
  if (!contact) return "noContact";
  if (frame.value && !frame.value.areas.includes("contact"))
    return "contactClosed";
  return contact.reachable ? "contactSet" : "contactUnreachable";
});

async function load() {
  publication.value = await result(
    api.GET("/api/groups/{id}/publication", { params }),
  );
}
void run(load);
const saved = () => {
  editing.value = false;
  return run(load, "common.saved");
};
async function withdraw() {
  const present = publication.value;
  if (!present) return;
  const { name } = props.group;
  const confirmed = await confirm({
    title: t("publicPages.groups.confirmWithdraw", { name }),
    message: t("publicPages.groups.withdrawConsequence"),
    action: t("publicPages.publication.withdraw"),
    danger: true,
  });
  if (!confirmed) return;
  const { image, contact } = present;
  await run(async () => {
    await result(
      api.PUT("/api/groups/{id}/publication", {
        params,
        body: {
          ...present,
          published: false,
          image: image && { id: image.id, alt: image.alt },
          contact: contact && {
            personId: contact.person.id,
            nameVisible: contact.nameVisible,
          },
        },
      }),
    );
    await load();
  }, "common.saved");
}
</script>

<template>
  <section class="panel stack no-print" :aria-label="$t(title)">
    <div class="toolbar">
      <h2>{{ $t(title) }}</h2>
      <div v-if="publication && !session.readOnly" class="actions">
        <q-btn
          v-if="publication.published"
          flat
          no-caps
          color="primary"
          :disable="busy"
          :label="$t('publicPages.publication.withdraw')"
          @click="withdraw"
        />
        <q-btn
          v-if="offer || active"
          :outline="offer || visible"
          no-caps
          color="primary"
          :label="$t(action)"
          @click="editing = true"
        />
      </div>
    </div>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <template v-if="publication">
      <p v-if="!offer" class="muted">
        {{ $t("publicPages.groups." + status) }}
      </p>
      <p class="muted">
        {{
          $t("publicPages.groups." + contactNote, {
            name: publication.contact
              ? `${publication.contact.person.firstName} ${publication.contact.person.lastName}`
              : "",
          })
        }}
        {{ publication.image ? $t("publicPages.groups.imageSet") : "" }}
      </p>
      <PublicLink v-if="visible" page :href="publicGroup(group.id)" />
      <PublicLinksHint v-if="!offer" />
    </template>
  </section>
  <GroupPublicationDialog
    v-if="editing && publication"
    :group-id="group.id"
    :name="group.name"
    :offer="offer"
    :publication="publication"
    @saved="saved"
    @close="editing = false"
  />
</template>

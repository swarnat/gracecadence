<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import { berlinDay } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";
import type { OfferGroup } from "../types";
import { publicAreas } from "../public-areas";
import Feedback from "./Feedback.vue";
import PublicLink from "./public/PublicLink.vue";
import PublicLinksHint from "./public/PublicLinksHint.vue";

const props = defineProps<{
  group: OfferGroup;
  offer: NonNullable<OfferGroup["offer"]>;
}>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error, notice } = useTask();

const active = computed(() => props.group.state === "ACTIVE");
const visible = computed(
  () => active.value && berlinDay() <= props.offer.endsOn,
);
const changeable = computed(
  () =>
    props.group.canPublish &&
    !session.readOnly &&
    (props.offer.published || visible.value),
);
const status = computed(() => {
  if (!props.offer.published)
    return active.value ? "unpublished" : "needsActive";
  return visible.value ? "published" : "hidden";
});
async function change() {
  const { published } = props.offer;
  const text = (key: string) =>
    t(`offers.publication.${key}`, { name: props.group.name });
  const confirmed = await confirm({
    title: text(published ? "confirmWithdraw" : "confirmPublish"),
    message: text(published ? "withdrawConsequence" : "publishConsequence"),
    action: text(published ? "withdraw" : "publish"),
    danger: published,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.PATCH("/api/offers/{id}/publication", {
        params: { path: { id: props.offer.id } },
        body: { published: !published },
      }),
    );
    emit("saved");
  }, "common.saved");
}
</script>

<template>
  <section class="panel stack" :aria-label="$t('offers.publication.title')">
    <div class="toolbar">
      <h2>{{ $t("offers.publication.title") }}</h2>
      <q-btn
        v-if="changeable"
        :outline="offer.published"
        color="primary"
        no-caps
        :disable="busy"
        :label="
          $t('offers.publication.' + (offer.published ? 'withdraw' : 'publish'))
        "
        @click="change"
      />
    </div>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <p class="muted">{{ $t("offers.publication." + status) }}</p>
    <PublicLink
      v-if="status === 'published'"
      page
      :href="publicAreas.offers + '/' + offer.id"
    />
    <PublicLinksHint v-if="changeable" />
  </section>
</template>

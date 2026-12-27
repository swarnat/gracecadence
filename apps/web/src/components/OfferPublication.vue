<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import { berlinDay } from "../date";
import { useSession } from "../session";
import { useTask } from "../task";
import type { OfferGroup } from "../types";
import Feedback from "./Feedback.vue";

const props = defineProps<{
  group: OfferGroup;
  offer: NonNullable<OfferGroup["offer"]>;
}>();
const emit = defineEmits<{ saved: [] }>();
const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error, notice } = useTask();

const path = computed(() => "/oeffentlich/angebote/" + props.offer.id);
const link = computed(() => new URL(path.value, window.location.origin).href);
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
/** The link to copy by hand if the browser refuses the clipboard. */
const manualLink = ref("");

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
async function copy() {
  manualLink.value = "";
  try {
    await navigator.clipboard.writeText(link.value);
    notice.value = t("offers.publication.copied");
  } catch {
    manualLink.value = link.value;
  }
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
    <div v-if="status === 'published'" class="actions">
      <RouterLink :to="path" target="_blank">{{
        $t("offers.publication.open")
      }}</RouterLink>
      <q-btn
        flat
        no-caps
        color="primary"
        :label="$t('offers.publication.copy')"
        @click="copy"
      />
    </div>
    <label v-if="manualLink" class="field"
      >{{ $t("offers.publication.link") }}
      <input :value="manualLink" readonly />
    </label>
  </section>
</template>

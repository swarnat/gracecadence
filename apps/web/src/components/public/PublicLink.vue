<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import Feedback from "../Feedback.vue";

/** A public address to open and to pass on. */
const props = defineProps<{
  /** Path in the app or a complete address. */
  href: string;
  /** Offers to open the page, which makes no sense for a calendar. */
  page?: boolean;
}>();
const { t } = useI18n();
const notice = ref("");
/** The link to copy by hand if the browser refuses the clipboard. */
const manualLink = ref("");

async function copy() {
  const link = new URL(props.href, location.origin).href;
  manualLink.value = "";
  try {
    await navigator.clipboard.writeText(link);
    notice.value = t("publicPages.link.copied");
  } catch {
    manualLink.value = link;
  }
}
</script>

<template>
  <div class="stack">
    <div class="actions">
      <RouterLink v-if="page" :to="href" target="_blank">{{
        $t("publicPages.link.open")
      }}</RouterLink>
      <q-btn
        flat
        no-caps
        color="primary"
        :label="$t('publicPages.link.copy')"
        @click="copy"
      />
    </div>
    <Feedback :notice="notice" />
    <label v-if="manualLink" class="field"
      >{{ $t("publicPages.link.manual") }}
      <input :value="manualLink" readonly />
    </label>
  </div>
</template>

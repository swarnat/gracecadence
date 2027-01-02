<script setup lang="ts">
import { computed, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { selectAll } from "../../dom";
import {
  embedCode,
  embeddedPages,
  type EmbeddedContent,
} from "../../embed-code";
import { loadPublicOffers } from "../../public-areas";
import { useTask } from "../../task";
import { uniqueNamed } from "../../unique";
import Feedback from "../Feedback.vue";
import SelectFilter from "../SelectFilter.vue";

/** Builds the code that shows a public list on another website. */
defineProps<{ campuses: readonly { id: string; name: string }[] }>();
const { t } = useI18n();
const { run, error, notice } = useTask();
const contents = Object.keys(embeddedPages) as EmbeddedContent[];
const content = ref<EmbeddedContent>("events");
const filter = reactive({ standort: "", art: "" });
const types = ref<{ id: string; name: string }[]>([]);
void run(async () => {
  const { offers, groups } = await loadPublicOffers();
  types.value = uniqueNamed(
    [...offers, ...groups].map(({ type }) => ({ id: type, name: type })),
  );
});
const code = computed(() =>
  embedCode(
    location.origin,
    content.value,
    t("embedding.contents." + content.value),
    { ...filter, art: content.value === "offers" ? filter.art : "" },
  ),
);
const copy = () =>
  run(() => navigator.clipboard.writeText(code.value), "embedding.copied");
</script>

<template>
  <section class="stack" aria-labelledby="embed-code">
    <h3 id="embed-code">{{ $t("embedding.code") }}</h3>
    <div class="fields">
      <label class="field"
        >{{ $t("embedding.content") }}
        <select v-model="content">
          <option v-for="key in contents" :key="key" :value="key">
            {{ $t("embedding.contents." + key) }}
          </option>
        </select>
      </label>
      <SelectFilter
        v-model="filter.standort"
        :label="$t('publicPages.events.campus')"
        :all="$t('publicPages.events.allCampuses')"
        :choices="campuses"
      />
      <SelectFilter
        v-if="content === 'offers'"
        v-model="filter.art"
        :label="$t('publicPages.groups.type')"
        :all="$t('publicPages.groups.allTypes')"
        :choices="types"
      />
    </div>
    <label class="field"
      >{{ $t("embedding.codeLabel") }}
      <textarea :value="code" rows="4" readonly @focus="selectAll" />
    </label>
    <p class="hint">{{ $t("embedding.codeHint") }}</p>
    <Feedback :error="error" :notice="notice" />
    <div>
      <q-btn
        outline
        no-caps
        color="primary"
        :label="$t('embedding.copy')"
        @click="copy"
      />
    </div>
  </section>
</template>

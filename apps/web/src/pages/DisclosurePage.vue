<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRoute } from "vue-router";
import { api, result, saveDownload } from "../api";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import { dateTime } from "../date";
import { disclosureSections } from "../disclosure";
import { useTask } from "../task";
import type { Disclosure, PersonDetail } from "../types";

const id = String(useRoute().params.id);
const params = { path: { id } };
const { t } = useI18n();
const { run, error, busy } = useTask();
const person = ref<PersonDetail>();
const disclosure = ref<Disclosure>();
const name = computed(() =>
  person.value ? person.value.firstName + " " + person.value.lastName : "",
);
const sections = computed(() =>
  disclosure.value ? disclosureSections(disclosure.value.data, t) : [],
);
const filled = computed(() =>
  sections.value.filter(({ entries }) => entries.length),
);
const empty = computed(() =>
  sections.value.filter(({ entries }) => !entries.length),
);

void run(async () => {
  person.value = await result(api.GET("/api/people/{id}", { params }));
});
function create() {
  return run(async () => {
    disclosure.value = await result(
      api.POST("/api/people/{id}/disclosure", { params }),
    );
  });
}
function print() {
  window.print();
}
function download() {
  const text = JSON.stringify(disclosure.value, null, 2);
  saveDownload(
    new Blob([text], { type: "application/json" }),
    "datenauskunft.json",
  );
}
</script>

<template>
  <PageHeading :title="$t('disclosure.title')" :summary="name" detail>
    <template #breadcrumb>
      <RouterLink :to="'/personen/' + id">{{ name }}</RouterLink>
    </template>
    <template v-if="disclosure">
      <q-btn
        color="primary"
        no-caps
        :label="$t('disclosure.print')"
        @click="print"
      />
      <q-btn
        color="primary"
        outline
        no-caps
        :label="$t('disclosure.download')"
        @click="download"
      />
    </template>
  </PageHeading>
  <div class="stack">
    <Feedback :error="error" :busy="busy" />
    <section v-if="person" class="panel stack no-print">
      <p>{{ $t("disclosure.intro", { name }) }}</p>
      <p>{{ $t("disclosure.check") }}</p>
      <p class="muted">{{ $t("disclosure.elsewhere") }}</p>
      <div>
        <q-btn
          v-if="person.canDisclose && !disclosure"
          color="primary"
          no-caps
          :disable="busy"
          :label="$t('disclosure.create')"
          @click="create"
        />
      </div>
    </section>
    <template v-if="disclosure">
      <p class="muted">
        {{ $t("disclosure.createdAt", { at: dateTime(disclosure.createdAt) }) }}
      </p>
      <section v-for="section in filled" :key="section.key" class="panel stack">
        <h2>{{ section.title }}</h2>
        <dl
          v-for="(entry, index) in section.entries"
          :key="index"
          class="gp-dl entry"
        >
          <div v-for="item in entry" :key="item.label">
            <dt>{{ item.label }}</dt>
            <dd>{{ item.value }}</dd>
          </div>
        </dl>
      </section>
      <section v-if="empty.length" class="panel stack">
        <h2>{{ $t("disclosure.nothing") }}</h2>
        <p>{{ empty.map(({ title }) => title).join(", ") }}</p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.entry + .entry {
  border-top: 1px solid var(--line);
  padding-top: var(--space-3);
}
dd {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
@media print {
  .entry {
    break-inside: avoid;
  }
}
</style>

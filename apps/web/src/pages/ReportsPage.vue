<script setup lang="ts">
import { factEntryPermissions } from "@gemeinde/contracts/access";
import { reportSections } from "@gemeinde/contracts/reports";
import { computed, ref, watch } from "vue";
import { api, result, saveDownload } from "../api";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import MissingFacts from "../components/reports/MissingFacts.vue";
import ReportCourse from "../components/reports/ReportCourse.vue";
import ReportTable from "../components/reports/ReportTable.vue";
import UsageLists from "../components/reports/UsageLists.vue";
import { berlinDay, formatMonth } from "../date";
import { useLatest } from "../latest";
import { fitPeriod, monthChoices } from "../report-months";
import { useSession } from "../session";
import { useTask } from "../task";
import type { Report } from "../types";

const session = useSession();
const months = monthChoices(berlinDay());
const current = berlinDay().slice(0, 7);
const period = ref({ from: current, to: current });
const campusId = ref("");
/** All campuses somebody may see; a chosen one does not shorten the choice. */
const choices = ref<Report["campuses"]>([]);
const report = ref<Report>();
const { run, busy, error } = useTask();

const filter = computed(() => ({
  ...period.value,
  ...(campusId.value && { campusId: campusId.value }),
}));
const loading = useLatest((signal) =>
  result(api.GET("/api/reports", { params: { query: filter.value }, signal })),
);
const mayRead = computed(() => session.has("report.read"));
watch(
  filter,
  () =>
    mayRead.value &&
    void run(async () => {
      const loaded = await loading.run();
      if (!loaded) return;
      report.value = loaded;
      if (!campusId.value)
        choices.value = loaded.campuses.filter(({ id }) => id);
    }),
  { immediate: true },
);

const sections = computed(() =>
  reportSections.map((key) => ({
    key,
    metrics: (report.value?.metrics ?? []).filter(
      ({ section }) => section === key,
    ),
  })),
);
const end = (side: "from" | "to") =>
  computed({
    get: () => period.value[side],
    set: (month) => {
      period.value = fitPeriod({ ...period.value, [side]: month }, side);
    },
  });
const from = end("from");
const to = end("to");
const exportCsv = () =>
  run(async () => {
    const text = await result(
      api.GET("/api/reports/export.csv", {
        params: { query: filter.value },
        parseAs: "text",
      }),
    );
    saveDownload(
      new Blob([text], { type: "text/csv;charset=utf-8" }),
      "auswertung.csv",
    );
  });
/** A link cannot carry the simulated person, so simulations go without. */
const printed = computed(
  () =>
    "/api/reports/export.pdf?" + new URLSearchParams(filter.value).toString(),
);
</script>

<template>
  <PageHeading :title="$t('reports.title')" :summary="$t('reports.summary')">
    <template v-if="mayRead">
      <q-btn
        v-if="!session.readOnly"
        outline
        color="primary"
        no-caps
        :label="$t('reports.print')"
        :href="printed"
        target="_blank"
        rel="noopener"
      />
      <q-btn
        outline
        color="primary"
        no-caps
        :label="$t('reports.export')"
        :disable="busy"
        @click="exportCsv"
      />
    </template>
  </PageHeading>
  <div class="stack">
    <section v-if="mayRead" class="panel stack">
      <div class="fields">
        <label class="field"
          >{{ $t("reports.from") }}
          <select v-model="from">
            <option v-for="month in months" :key="month" :value="month">
              {{ formatMonth(month + "-01") }}
            </option>
          </select>
        </label>
        <label class="field"
          >{{ $t("reports.to") }}
          <select v-model="to">
            <option v-for="month in months" :key="month" :value="month">
              {{ formatMonth(month + "-01") }}
            </option>
          </select>
        </label>
        <label v-if="choices.length > 1" class="field"
          >{{ $t("reports.campus") }}
          <select v-model="campusId">
            <option value="">{{ $t("reports.allCampuses") }}</option>
            <option
              v-for="campus in choices"
              :key="campus.id ?? ''"
              :value="campus.id"
            >
              {{ campus.name }}
            </option>
          </select>
        </label>
      </div>
      <Feedback :busy="busy" :error="error" />
    </section>
    <template v-if="report">
      <section
        v-for="{ key, metrics } in sections"
        :key="key"
        class="panel stack"
        :aria-label="$t('reports.sections.' + key)"
      >
        <h2>{{ $t("reports.sections." + key) }}</h2>
        <p v-if="!metrics.length" class="muted">{{ $t("reports.noKinds") }}</p>
        <ReportTable
          v-else
          :label="$t('reports.sections.' + key)"
          :campuses="report.campuses"
          :metrics="metrics"
        />
        <template v-if="report.months.length > 1 && metrics.length">
          <h3>{{ $t("reports.course") }}</h3>
          <ReportCourse
            :label="$t('reports.course')"
            :months="report.months"
            :metrics="metrics"
          />
        </template>
        <p
          v-if="
            key === 'SERVICES' &&
            session.hasAny(['service.read', 'service.assign'])
          "
        >
          <RouterLink to="/dienstplan">{{
            $t("reports.openServices")
          }}</RouterLink>
        </p>
      </section>
      <UsageLists :filter="filter" />
      <section class="panel stack">
        <p class="hint">{{ $t("reports.provisionalHint") }}</p>
        <p class="hint">{{ $t("reports.unknownHint") }}</p>
        <p class="hint">{{ $t("reports.noAttendance") }}</p>
      </section>
    </template>
    <MissingFacts
      v-if="session.hasAny([...factEntryPermissions, 'settings.manage'])"
    />
  </div>
</template>

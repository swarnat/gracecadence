<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useRouter } from "vue-router";
import { api, result, saveDownload } from "../api";
import { useConfirm } from "../confirm";
import { berlinDay, formatDay } from "../date";
import { displayFields } from "../event-fields";
import { useLatest } from "../latest";
import { requestMailTo } from "../mail-recipients";
import {
  groupRegistrations,
  outcomeOf,
  type RegistrationGroup,
} from "../registration-sections";
import type { RegistrationTarget } from "../registration-entries";
import { useSession } from "../session";
import { useTask } from "../task";
import type {
  OfferRegistration,
  OfferRegistrations,
  Registration,
} from "../types";
import EventFieldValues from "./EventFieldValues.vue";
import Feedback from "./Feedback.vue";
import GuestHint from "./GuestHint.vue";
import RegistrationDialog from "./RegistrationDialog.vue";

const props = defineProps<{
  offerId: string;
  name: string;
  /** Changes whenever the offer or its members were loaded again. */
  version: number;
  /** Whether the person may decide about registrations. */
  manageable: boolean;
  /** Whether the offer still takes registrations by the staff. */
  registrable: boolean;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const router = useRouter();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error, notice } = useTask();

const loaded = ref<OfferRegistrations>();
const sections = computed(() =>
  groupRegistrations(loaded.value?.registrations ?? []),
);
const canWrite = computed(() => session.has("mail.send") && !session.readOnly);

const registering = ref<RegistrationTarget>();
function register() {
  registering.value = {
    id: props.offerId,
    name: props.name,
    manageable: true,
    registrations: sections.value.flatMap(({ key, groups }) =>
      key === "ended"
        ? []
        : groups.flatMap(({ registrations }) => registrations),
    ),
  };
}
defineExpose({ register });

const latest = useLatest((signal, id: string) =>
  result(
    api.GET("/api/offers/{id}/registrations", {
      params: { path: { id } },
      signal,
    }),
  ),
);
async function load() {
  loaded.value = (await latest.run(props.offerId)) ?? loaded.value;
}
watch(
  () => [props.offerId, props.version] as const,
  ([id], previous) => {
    if (previous?.[0] !== id) loaded.value = undefined;
    // Keep the notice of the decision that caused the reload.
    const shown = notice.value;
    void run(load).then(() => {
      notice.value ||= shown;
    });
  },
  { immediate: true },
);

const fullName = ({ firstName, lastName }: OfferRegistration["person"]) =>
  `${firstName} ${lastName}`;
const namesOf = ({ registrations }: RegistrationGroup) =>
  registrations.map(({ person }) => fullName(person)).join(", ");
const submissionPath = (id: string) => ({ params: { path: { id } } });

/** Runs a decision; the page then loads the offer, members and this list. */
async function decide(work: () => Promise<string>) {
  await run(async () => {
    const message = await work();
    notice.value = t(message);
    emit("changed");
  });
}
const approve = ({ id }: RegistrationGroup) =>
  decide(async () => {
    const changed = await result(
      api.POST(
        "/api/registrations/submissions/{id}/approve",
        submissionPath(id),
      ),
    );
    return "offers.registrations." + outcomeOf(changed);
  });
const prioritize = ({ id }: RegistrationGroup) =>
  decide(async () => {
    await result(
      api.POST(
        "/api/registrations/submissions/{id}/prioritize",
        submissionPath(id),
      ),
    );
    return "offers.registrations.prioritized";
  });
async function end({ id, person }: OfferRegistration, reject: boolean) {
  const names = fullName(person);
  const text = (key: string) => t("offers.registrations." + key, { names });
  const confirmed = await confirm({
    title: text(reject ? "confirmReject" : "confirmCancel"),
    message: text(reject ? "rejectConsequence" : "cancelConsequence"),
    action: text(reject ? "reject" : "cancel"),
    danger: true,
  });
  if (!confirmed) return;
  await decide(async () => {
    if (reject)
      await result(
        api.POST("/api/registrations/{id}/reject", submissionPath(id)),
      );
    else
      await result(
        api.POST("/api/registrations/{id}/cancel", submissionPath(id)),
      );
    return `offers.registrations.${reject ? "rejected" : "cancelled"}`;
  });
}

async function remove({ id, person }: OfferRegistration) {
  const names = fullName(person);
  const confirmed = await confirm({
    title: t("offers.registrations.confirmDelete"),
    message: t("offers.registrations.deleteConsequence", { names }),
    action: t("person.deleteAction"),
    danger: true,
  });
  if (!confirmed) return;
  await decide(async () => {
    await result(api.DELETE("/api/registrations/{id}", submissionPath(id)));
    return "offers.registrations.deleted";
  });
}

function registered(saved: Registration[]) {
  notice.value = t("offers.registrations.registered." + outcomeOf(saved));
  emit("changed");
}

function download() {
  return run(async () => {
    const text = await result(
      api.GET("/api/offers/{id}/registrations/export.csv", {
        params: { path: { id: props.offerId } },
        parseAs: "text",
      }),
    );
    saveDownload(
      new Blob([text], { type: "text/csv;charset=utf-8" }),
      t("offers.registrations.file", { name: props.name }),
    );
  });
}
async function write(groups: RegistrationGroup[]) {
  requestMailTo(
    groups.map(({ registrations: [first] }) => first.submittedBy.id),
  );
  await router.push("/nachrichten");
}
</script>

<template>
  <section class="panel stack" :aria-label="$t('offers.registrations.title')">
    <div class="toolbar">
      <h2>{{ $t("offers.registrations.title") }}</h2>
      <div class="actions">
        <q-btn
          v-if="manageable && registrable"
          color="primary"
          no-caps
          :label="$t('offers.registrations.register')"
          :disable="busy || !loaded"
          @click="register"
        />
        <q-btn
          v-if="sections.length && !session.readOnly"
          outline
          no-caps
          color="primary"
          :label="$t('offers.registrations.export')"
          :disable="busy"
          @click="download"
        />
      </div>
    </div>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <template v-if="loaded">
      <p v-if="!sections.length" class="muted">
        {{ $t("offers.registrations.empty") }}
      </p>
      <p v-else class="muted">
        {{ $t("offers.registrations.free", { count: loaded.freePlaces }) }}
      </p>
      <section
        v-for="{ key, count, groups } in sections"
        :key="key"
        class="stack"
        :aria-label="$t('offers.registrations.sections.' + key)"
      >
        <div class="toolbar">
          <h3>
            {{ $t("offers.registrations.sections." + key) }} ({{ count }})
          </h3>
          <q-btn
            v-if="canWrite"
            flat
            no-caps
            :label="$t('offers.registrations.write')"
            :aria-label="
              $t('offers.registrations.writeLabel', {
                state: $t('offers.registrations.sections.' + key),
              })
            "
            @click="write(groups)"
          />
        </div>
        <article v-for="group in groups" :key="group.id" class="submission">
          <div class="toolbar">
            <p class="muted">
              {{
                $t("offers.registrations.submitted", {
                  day: formatDay(berlinDay(group.registrations[0].submittedAt)),
                  name: fullName(group.registrations[0].submittedBy),
                })
              }}<template v-if="group.registrations.length > 1">
                · {{ $t("offers.registrations.together") }}</template
              >
            </p>
            <q-btn
              v-if="manageable && key === 'REQUESTED'"
              color="primary"
              no-caps
              :label="$t('offers.registrations.approve')"
              :aria-label="
                $t('offers.registrations.approveLabel', {
                  names: namesOf(group),
                })
              "
              :disable="busy"
              @click="approve(group)"
            />
            <q-btn
              v-if="
                manageable && key === 'WAITLISTED' && group.id !== groups[0]?.id
              "
              outline
              no-caps
              color="primary"
              :label="$t('offers.registrations.prioritize')"
              :aria-label="
                $t('offers.registrations.prioritizeLabel', {
                  names: namesOf(group),
                })
              "
              :disable="busy"
              @click="prioritize(group)"
            />
          </div>
          <GuestHint :registration="group.registrations[0]" />
          <div
            v-for="item in group.registrations"
            :key="item.id"
            class="registration"
          >
            <div class="toolbar">
              <span>
                <strong>{{ fullName(item.person) }}</strong>
                <span class="muted"> · {{ item.role.name }}</span>
                <span v-if="key === 'ended'" class="muted">
                  ·
                  {{
                    $t(
                      item.left
                        ? "offers.registrations.left"
                        : "registrations.states." + item.state,
                    )
                  }}</span
                >
              </span>
              <q-btn
                v-if="manageable && key !== 'ended'"
                flat
                no-caps
                color="negative"
                :label="
                  $t(
                    'offers.registrations.' +
                      (key === 'REQUESTED' ? 'reject' : 'cancel'),
                  )
                "
                :aria-label="
                  $t(
                    'offers.registrations.' +
                      (key === 'REQUESTED' ? 'rejectLabel' : 'cancelLabel'),
                    { names: fullName(item.person) },
                  )
                "
                :disable="busy"
                @click="end(item, key === 'REQUESTED')"
              />
              <q-btn
                v-if="manageable"
                flat
                no-caps
                color="negative"
                :label="$t('offers.registrations.delete')"
                :aria-label="
                  $t('offers.registrations.deleteLabel', {
                    names: fullName(item.person),
                  })
                "
                :disable="busy"
                @click="remove(item)"
              />
            </div>
            <EventFieldValues
              :fields="displayFields(loaded.fields, item.values)"
            />
          </div>
        </article>
      </section>
    </template>
    <RegistrationDialog v-model="registering" @saved="registered" />
  </section>
</template>

<style scoped>
.submission {
  display: grid;
  gap: var(--space-2);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  padding: var(--space-3) var(--space-4);
}
.submission p {
  margin: 0;
}
</style>

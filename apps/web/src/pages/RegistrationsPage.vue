<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import RegistrationDialog from "../components/RegistrationDialog.vue";
import { formatDay, formatDayRange } from "../date";
import { useLatest } from "../latest";
import { useSession } from "../session";
import { useTask } from "../task";
import type {
  OpenOffer,
  OwnRegistrations,
  Registration,
  RegistrationInput,
} from "../types";

const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, error, busy, notice } = useTask();
const own = ref<OwnRegistrations>();
const registering = ref<OpenOffer>();

const latest = useLatest((signal) =>
  result(api.GET("/api/registrations/own", { signal })),
);
async function load() {
  own.value = (await latest.run()) ?? own.value;
}
void run(load);

function ages({ minAge: min, maxAge: max }: OpenOffer) {
  if (min !== null && max !== null)
    return t("registrations.ageBetween", { min, max });
  if (min !== null) return t("registrations.ageFrom", { min });
  return max === null ? "" : t("registrations.ageTo", { max });
}
/** Whether somebody is left whom the actor can register. */
function canRegister(offer: OpenOffer) {
  const registered = offer.registrations.map(({ person }) => person.id);
  return (
    offer.open &&
    !session.readOnly &&
    !!own.value?.people.some(({ id }) => !registered.includes(id))
  );
}
const send = (body: RegistrationInput) =>
  result(api.POST("/api/registrations", { body }));
async function cancel(offer: OpenOffer, { id, person, state }: Registration) {
  const names = {
    person: `${person.firstName} ${person.lastName}`,
    name: offer.name,
  };
  const confirmed = await confirm({
    title: t("registrations.confirmCancel"),
    message: t(
      state === "CONFIRMED"
        ? "registrations.cancelConfirmed"
        : "registrations.cancelWaiting",
      names,
    ),
    action: t("registrations.cancel"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.POST("/api/registrations/{id}/cancel", {
        params: { path: { id } },
      }),
    );
    await load();
  }, "registrations.cancelled");
}
</script>

<template>
  <PageHeading
    :title="$t('registrations.title')"
    :summary="$t('registrations.summary')"
  />
  <div class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <p v-if="own && !own.offers.length" class="panel muted">
      {{ $t("registrations.empty") }}
    </p>
    <section
      v-for="offer in own?.offers"
      :key="offer.id"
      class="panel stack"
      :aria-label="offer.name"
    >
      <div class="toolbar">
        <div>
          <h2>{{ offer.name }}</h2>
          <p class="muted">{{ offer.type }}</p>
        </div>
        <q-btn
          v-if="canRegister(offer)"
          color="primary"
          no-caps
          :label="$t('registrations.register')"
          :aria-label="$t('registrations.registerLabel', { name: offer.name })"
          @click="registering = offer"
        />
      </div>
      <dl class="gp-dl">
        <div>
          <dt>{{ $t("offers.period") }}</dt>
          <dd>{{ formatDayRange(offer.startsOn, offer.endsOn) }}</dd>
        </div>
        <div>
          <dt>{{ $t("offers.deadline") }}</dt>
          <dd>{{ formatDay(offer.deadline) }}</dd>
        </div>
        <div v-if="offer.open">
          <dt>{{ $t("registrations.freePlaces") }}</dt>
          <dd>{{ offer.freePlaces }}</dd>
        </div>
        <div v-if="ages(offer)">
          <dt>{{ $t("registrations.ages") }}</dt>
          <dd>{{ ages(offer) }}</dd>
        </div>
      </dl>
      <p v-if="!offer.open" class="muted">{{ $t("registrations.closed") }}</p>
      <p v-else-if="offer.approval === 'MANUAL'" class="muted">
        {{ $t("registrations.manual") }}
      </p>
      <p v-else-if="!offer.freePlaces" class="muted">
        {{ $t("registrations.full") }}
      </p>
      <template v-if="offer.registrations.length">
        <h3>{{ $t("registrations.own") }}</h3>
        <ul>
          <li v-for="item in offer.registrations" :key="item.id">
            <div class="actions">
              <span>
                {{ item.person.firstName }} {{ item.person.lastName }}
                <span class="pill" :class="item.state">{{
                  $t("registrations.states." + item.state)
                }}</span>
              </span>
              <q-btn
                v-if="offer.cancellable && !session.readOnly"
                flat
                no-caps
                color="negative"
                :disable="busy"
                :label="$t('registrations.cancel')"
                :aria-label="
                  $t('registrations.cancelLabel', {
                    person: item.person.firstName,
                    name: offer.name,
                  })
                "
                @click="cancel(offer, item)"
              />
            </div>
          </li>
        </ul>
        <p v-if="!offer.cancellable" class="muted">
          {{ $t("registrations.cancelClosed") }}
        </p>
      </template>
    </section>
  </div>
  <RegistrationDialog
    v-model="registering"
    :people="own?.people ?? []"
    :send="send"
    @saved="run(load, 'registrations.submitted')"
  />
</template>

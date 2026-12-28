<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import Feedback from "../components/Feedback.vue";
import OfferFacts from "../components/OfferFacts.vue";
import PageHeading from "../components/PageHeading.vue";
import RegistrationDialog from "../components/RegistrationDialog.vue";
import { useLatest } from "../latest";
import type { RegistrationTarget } from "../registration-entries";
import { outcomeOf } from "../registration-sections";
import { useSession } from "../session";
import { useTask } from "../task";
import type { OpenOffer, OwnRegistrations, Registration } from "../types";

const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, error, busy, notice } = useTask();
const own = ref<OwnRegistrations>();
const registering = ref<RegistrationTarget>();

const latest = useLatest((signal) =>
  result(api.GET("/api/registrations/own", { signal })),
);
async function load() {
  own.value = (await latest.run()) ?? own.value;
}
void run(load);

/** Whether somebody is left whom the actor can register. */
function canRegister(offer: OpenOffer) {
  const registered = offer.registrations.map(({ person }) => person.id);
  return (
    offer.open &&
    !session.readOnly &&
    (offer.manageable ||
      !!own.value?.people.some(({ id }) => !registered.includes(id)))
  );
}
function register(offer: OpenOffer) {
  const people = own.value?.people ?? [];
  registering.value = { ...offer, own: { ...offer, people } };
}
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
          @click="register(offer)"
        />
      </div>
      <OfferFacts :offer="offer" />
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
    @saved="
      (saved, mode) =>
        run(
          load,
          mode === 'own'
            ? 'registrations.submitted'
            : 'offers.registrations.registered.' + outcomeOf(saved),
        )
    "
  />
</template>

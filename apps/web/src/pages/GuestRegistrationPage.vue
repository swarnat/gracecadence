<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import { useConfirm } from "../confirm";
import { formatDay, formatDayRange } from "../date";
import { useTask } from "../task";
import type { GuestRegistration, Registration } from "../types";

/** The link stays usable, so its token remains in the address. */
const token = new URLSearchParams(location.hash.slice(1)).get("token") ?? "";
const { t } = useI18n();
const confirm = useConfirm();
const { run, busy, error, notice } = useTask();
const entry = ref<GuestRegistration>();
const active = computed(() =>
  entry.value?.registrations.some(({ state }) => cancellable(state)),
);
const cancellable = (state: Registration["state"]) =>
  state !== "CANCELLED" && state !== "REJECTED";

void run(async () => {
  entry.value = await result(
    api.POST("/api/registration-link/preview", { body: { token } }),
  );
});
const accept = () =>
  run(async () => {
    entry.value = await result(
      api.POST("/api/registration-link/confirm", { body: { token } }),
    );
  }, "guest.confirmed");
async function cancel({ id, person, state }: Registration) {
  const names = {
    person: `${person.firstName} ${person.lastName}`,
    name: entry.value?.offer.name ?? "",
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
    entry.value = await result(
      api.POST("/api/registration-link/cancel", {
        body: { token, registrationId: id },
      }),
    );
  }, "registrations.cancelled");
}
</script>

<template>
  <div class="stack">
    <h1>
      {{ $t(entry?.confirmed ? "guest.manageTitle" : "guest.confirmTitle") }}
    </h1>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <section v-if="entry" class="panel stack" :aria-label="entry.offer.name">
      <div>
        <h2>{{ entry.offer.name }}</h2>
        <p class="muted">{{ entry.offer.type }}</p>
      </div>
      <dl class="gp-dl">
        <div>
          <dt>{{ $t("offers.period") }}</dt>
          <dd>
            {{ formatDayRange(entry.offer.startsOn, entry.offer.endsOn) }}
          </dd>
        </div>
        <div>
          <dt>{{ $t("offers.deadline") }}</dt>
          <dd>{{ formatDay(entry.offer.deadline) }}</dd>
        </div>
      </dl>
      <template v-if="!entry.confirmed">
        <p>{{ $t("guest.confirmText") }}</p>
        <ul>
          <li
            v-for="person in entry.people"
            :key="person.firstName + ' ' + person.lastName"
          >
            {{ person.firstName }} {{ person.lastName }}
          </li>
        </ul>
        <q-btn
          color="primary"
          no-caps
          :label="$t('guest.confirm')"
          :disable="busy"
          @click="accept"
        />
      </template>
      <template v-else>
        <p v-if="!entry.registrations.length" class="muted">
          {{ $t("guest.none") }}
        </p>
        <ul v-else>
          <li v-for="item in entry.registrations" :key="item.id">
            <div class="actions">
              <span>
                {{ item.person.firstName }} {{ item.person.lastName }}
                <span class="pill" :class="item.state">{{
                  $t("registrations.states." + item.state)
                }}</span>
              </span>
              <q-btn
                v-if="entry.cancellable && cancellable(item.state)"
                flat
                no-caps
                color="negative"
                :disable="busy"
                :label="$t('registrations.cancel')"
                :aria-label="
                  $t('registrations.cancelLabel', {
                    person: item.person.firstName,
                    name: entry.offer.name,
                  })
                "
                @click="cancel(item)"
              />
            </div>
          </li>
        </ul>
        <p v-if="active && !entry.cancellable" class="muted">
          {{ $t("registrations.cancelClosed") }}
        </p>
        <p class="muted">{{ $t("guest.manageHint") }}</p>
      </template>
    </section>
  </div>
</template>

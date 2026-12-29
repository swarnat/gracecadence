<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import { dateTime } from "../../date";
import { useSession } from "../../session";
import type { Invitation } from "../../types";

const props = defineProps<{
  personId: string;
  email: string | null | undefined;
  writable: boolean;
  /** Changes after the person was saved; reloads the invitation. */
  revision: number;
  run: (callback: () => Promise<void>, message?: string) => Promise<void>;
}>();
const session = useSession();
const { t } = useI18n();
const ask = useConfirm();
const params = computed(() => ({ path: { id: props.personId } }));
const invitation = ref<Invitation | null>();
/** Only the access managers may renew an existing account. */
const canSend = computed(
  () =>
    props.writable &&
    !!props.email &&
    (!invitation.value?.hasAccount || session.can("access.manage")),
);

watch(
  () => props.revision,
  () =>
    props.run(async () => {
      invitation.value = await result(
        api.GET("/api/people/{id}/invitation", { params: params.value }),
      );
    }),
  { immediate: true },
);

async function invite() {
  const email = props.email ?? undefined;
  if (
    invitation.value?.hasAccount &&
    !(await ask({
      title: t("person.renewAccount"),
      message: t("person.renewMessage", { email }),
      action: t("person.renewAccount"),
    }))
  )
    return;
  await props.run(async () => {
    invitation.value = await result(
      api.POST("/api/people/{id}/invitation", {
        params: params.value,
        body: { email },
      }),
    );
  }, "common.saved");
}
</script>

<template>
  <section class="panel stack">
    <h2>{{ $t("person.invitations") }}</h2>
    <p v-if="invitation">
      {{ invitation.email }} · {{ $t("state." + invitation.state) }}
      <template v-if="invitation.createdAt">
        · {{ dateTime(invitation.createdAt) }}
      </template>
    </p>
    <p v-else class="muted">{{ $t("person.noInvitation") }}</p>
    <p v-if="invitation?.loginEmail" class="error">
      {{ $t("person.formerLogin", { email: invitation.loginEmail }) }}
    </p>
    <p v-if="writable && !email" class="muted">
      {{ $t("person.invitationNeedsEmail") }}
    </p>
    <div v-if="canSend">
      <q-btn
        outline
        color="primary"
        no-caps
        :label="
          $t(
            invitation?.hasAccount
              ? 'person.renewAccount'
              : invitation
                ? 'person.resendInvitation'
                : 'person.sendInvitation',
          )
        "
        @click="invite"
      />
    </div>
  </section>
</template>

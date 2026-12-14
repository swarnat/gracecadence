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
  hasEmail: boolean;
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
const canSend = computed(() => {
  const state = invitation.value?.state;
  const verify =
    !!invitation.value?.requiresVerification && session.can("access.manage");
  return (
    props.writable &&
    props.hasEmail &&
    ((state !== "ACCEPTED" && state !== "VERIFICATION_REQUIRED") || verify)
  );
});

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
  if (
    invitation.value?.requiresVerification &&
    session.can("access.manage") &&
    !(await ask({
      title: t("person.verifyTitle"),
      message: t("person.verifyMessage"),
      action: t("person.resendInvitation"),
    }))
  )
    return;
  await props.run(async () => {
    invitation.value = await result(
      api.POST("/api/people/{id}/invitation", { params: params.value }),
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
    <div v-if="canSend">
      <q-btn
        outline
        color="primary"
        no-caps
        :label="
          $t(invitation ? 'person.resendInvitation' : 'person.sendInvitation')
        "
        @click="invite"
      />
    </div>
  </section>
</template>

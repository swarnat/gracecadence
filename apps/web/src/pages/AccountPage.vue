<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { onBeforeRouteLeave } from "vue-router";
import { toDataURL } from "qrcode";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import NotificationSettings from "../components/notifications/NotificationSettings.vue";
import OwnNewsletters from "../components/newsletters/OwnNewsletters.vue";
import PageHeading from "../components/PageHeading.vue";
import { useI18n } from "vue-i18n";
import { useConfirm } from "../confirm";
import FormActions from "../components/FormActions.vue";
import { useSession } from "../session";
import { useTask } from "../task";

const session = useSession();
const setup = ref<{ secret: string; uri: string }>();
const qrCode = ref("");
const codes = ref<string[]>([]);
const code = ref("");
const password = ref("");
const { run, error, busy, notice } = useTask();
const { t } = useI18n();
const ask = useConfirm();

function beforeUnload(event: BeforeUnloadEvent) {
  if (codes.value.length) event.preventDefault();
}
onMounted(() => window.addEventListener("beforeunload", beforeUnload));
onUnmounted(() => window.removeEventListener("beforeunload", beforeUnload));
onBeforeRouteLeave(
  () =>
    !codes.value.length ||
    ask({
      title: t("account.leaveTitle"),
      message: t("account.leaveMessage"),
      action: t("account.leave"),
    }),
);

function downloadCodes() {
  const blob = new Blob([codes.value.join("\n") + "\n"], {
    type: "text/plain;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "wiederherstellungscodes.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function cancelSetup() {
  qrCode.value = "";
  setup.value = undefined;
  code.value = "";
}

function begin() {
  return run(async () => {
    const body = { password: password.value };
    password.value = "";
    const enrollment = await result(api.POST("/api/auth/totp/setup", { body }));
    qrCode.value = await toDataURL(enrollment.uri, { width: 224 }).catch(
      () => "",
    );
    setup.value = enrollment;
  });
}
function confirm() {
  return run(async () => {
    codes.value = (
      await result(
        api.POST("/api/auth/totp/confirm", {
          body: { code: code.value.replace(/\s/g, "") },
        }),
      )
    ).codes;
    cancelSetup();
    await session.load();
  }, "common.saved");
}
function disable() {
  return run(async () => {
    await result(
      api.POST("/api/auth/totp/disable", {
        body: { password: password.value, code: code.value },
      }),
    );
    codes.value = [];
    password.value = "";
    code.value = "";
    await session.load();
  }, "common.saved");
}
</script>

<template>
  <PageHeading :title="$t('nav.account')" :summary="session.actor?.name" />
  <section v-if="!session.readOnly" class="panel stack">
    <h2>
      {{ $t("auth.totp") }}
      <span class="pill">{{
        $t(session.actor?.totpEnabled ? "auth.active" : "auth.inactive")
      }}</span>
    </h2>
    <p v-if="session.actor?.secondFactorMissing" class="notice" role="status">
      {{ $t("account.secondFactorMissing") }}
    </p>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <div v-if="codes.length" class="notice">
      <p>{{ $t("auth.recover") }}</p>
      <pre>{{ codes.join("\n") }}</pre>
      <q-btn
        outline
        no-caps
        :label="$t('account.downloadCodes')"
        @click="downloadCodes"
      />
      <q-btn flat no-caps :label="$t('common.close')" @click="codes = []" />
    </div>
    <form
      v-if="!session.actor?.totpEnabled && !setup"
      class="stack"
      @submit.prevent="begin"
    >
      <label class="field">
        {{ $t("auth.password") }}
        <input
          v-model="password"
          type="password"
          autocomplete="current-password"
          required
        />
      </label>
      <div>
        <q-btn
          type="submit"
          color="primary"
          no-caps
          :label="$t('auth.setup')"
          :disable="busy"
        />
      </div>
    </form>
    <form v-else-if="setup" class="stack" @submit.prevent="confirm">
      <p>{{ $t("auth.totpIntro") }}</p>
      <img
        v-if="qrCode"
        :src="qrCode"
        :alt="$t('account.qrCode')"
        width="224"
        height="224"
      />
      <p>
        {{ $t("auth.secret") }} <code>{{ setup.secret }}</code>
      </p>
      <a :href="setup.uri">{{ $t("auth.openAuthenticator") }}</a>
      <label class="field"
        >{{ $t("auth.code") }}
        <input
          v-model="code"
          autocomplete="one-time-code"
          inputmode="numeric"
          required
      /></label>
      <FormActions
        :label="$t('auth.confirm')"
        :busy="busy"
        cancelable
        @cancel="cancelSetup"
      />
    </form>
    <form v-else class="stack" @submit.prevent="disable">
      <div class="fields">
        <label class="field"
          >{{ $t("auth.password") }}
          <input
            v-model="password"
            type="password"
            autocomplete="current-password"
            required
        /></label>
        <label class="field"
          >{{ $t("auth.code") }}
          <input v-model="code" autocomplete="one-time-code" required
        /></label>
      </div>
      <div>
        <q-btn
          outline
          color="primary"
          type="submit"
          no-caps
          :label="$t('auth.disable')"
          :disable="busy"
        />
      </div>
    </form>
  </section>
  <NotificationSettings
    v-if="!session.readOnly && !session.actor?.secondFactorMissing"
  />
  <OwnNewsletters v-if="!session.actor?.secondFactorMissing" />
</template>

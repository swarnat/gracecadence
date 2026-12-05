<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import { onBeforeRouteLeave } from "vue-router";
import { toDataURL } from "qrcode";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import PageHeading from "../components/PageHeading.vue";
import { useSession } from "../session";
import { useTask } from "../task";

const session = useSession();
const setup = ref<{ secret: string; uri: string }>();
const qrCode = ref("");
const codes = ref<string[]>([]);
const code = ref("");
const password = ref("");
const { run, error, busy, notice } = useTask();

function beforeUnload(event: BeforeUnloadEvent) {
  if (codes.value.length) event.preventDefault();
}
onMounted(() => window.addEventListener("beforeunload", beforeUnload));
onUnmounted(() => window.removeEventListener("beforeunload", beforeUnload));
onBeforeRouteLeave(
  () =>
    !codes.value.length ||
    window.confirm(
      "Hast du deine Wiederherstellungscodes gesichert? Du kannst sie später nicht erneut anzeigen.",
    ),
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
  <section class="panel stack">
    <h2>
      {{ $t("auth.totp") }}
      <span class="pill">{{
        $t(session.actor?.totpEnabled ? "auth.active" : "auth.inactive")
      }}</span>
    </h2>
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <div v-if="codes.length" class="notice">
      <p>{{ $t("auth.recover") }}</p>
      <pre>{{ codes.join("\n") }}</pre>
      <q-btn
        outline
        no-caps
        label="Codes herunterladen"
        @click="downloadCodes"
      />
      <q-btn flat no-caps :label="$t('common.close')" @click="codes = []" />
    </div>
    <template v-if="!session.actor?.simulation">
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
          alt="QR-Code für die Authenticator-App"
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
        <div>
          <q-btn
            color="primary"
            type="submit"
            no-caps
            :label="$t('auth.confirm')"
            :disable="busy"
          />
          <q-btn
            flat
            no-caps
            :label="$t('common.cancel')"
            :disable="busy"
            @click="cancelSetup"
          />
        </div>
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
    </template>
  </section>
</template>

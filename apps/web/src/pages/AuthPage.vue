<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { api, result } from "../api";
import Feedback from "../components/Feedback.vue";
import { useSession } from "../session";
import { useTask } from "../task";

const route = useRoute();
const router = useRouter();
const session = useSession();
const screen = computed(() => route.meta.screen);
const credentials = ref({ email: "", password: "", code: "" });
const token = ref(
  new URLSearchParams(location.hash.slice(1)).get("token") ?? "",
);
const completed = ref(false);
const { run, busy, error, notice } = useTask();
const login = computed(() => screen.value === "login");
const invite = computed(() => screen.value === "invitation");
const settingPassword = computed(
  () => !login.value && (invite.value || !!token.value),
);
const minimum = ref<number>();
function loadPasswordPolicy() {
  return run(async () => {
    const policy = await result(api.GET("/api/auth/password-policy"));
    minimum.value = policy.minLength;
  });
}
watch(
  settingPassword,
  (setting) => {
    if (setting && minimum.value === undefined) void loadPasswordPolicy();
  },
  { immediate: true },
);
const title = computed(() =>
  login.value ? "auth.login" : invite.value ? "auth.invite" : "auth.reset",
);

function internalPath(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  try {
    const url = new URL(value, location.origin);
    if (url.origin === location.origin && !url.pathname.startsWith("//"))
      return url.pathname + url.search + url.hash;
  } catch {
    return null;
  }
  return null;
}

function submit() {
  if (login.value)
    return run(async () => {
      await session.login(credentials.value);
      const fallback =
        session.has("calendar.read") || session.has("event.read")
          ? "/kalender"
          : "/meine-dienste";
      const next = internalPath(route.query.weiter) ?? fallback;
      await router.replace(next);
    });
  if (!settingPassword.value)
    return run(async () => {
      await result(
        api.POST("/api/auth/reset-request", {
          body: { email: credentials.value.email },
        }),
      );
    }, "auth.resetSent");
  if (minimum.value === undefined) return;
  return run(async () => {
    const body = { token: token.value, password: credentials.value.password };
    await result(
      invite.value
        ? api.POST("/api/auth/accept-invitation", { body })
        : api.POST("/api/auth/reset", { body }),
    );
    completed.value = true;
    history.replaceState(history.state, "", route.path);
  }, "auth.redeemed");
}
</script>

<template>
  <section class="panel stack">
    <h1>{{ $t(title) }}</h1>
    <p v-if="login || invite" class="muted">
      {{ $t(login ? "auth.loginInfo" : "auth.inviteInfo") }}
    </p>
    <Feedback :error="error" :notice="notice" :busy="busy" />
    <form v-if="!completed" class="stack" @submit.prevent="submit">
      <label v-if="!settingPassword" class="field"
        >{{ $t("auth.email") }}
        <input
          v-model="credentials.email"
          type="email"
          name="email"
          autocomplete="username"
          required
        />
      </label>
      <label v-if="login || settingPassword" class="field"
        >{{ $t(login ? "auth.password" : "auth.newPassword") }}
        <input
          v-model="credentials.password"
          type="password"
          name="password"
          :autocomplete="login ? 'current-password' : 'new-password'"
          :minlength="login ? 1 : minimum"
          required
        />
        <small v-if="settingPassword && minimum !== undefined" class="muted">{{
          $t("auth.passwordRule", { count: minimum })
        }}</small>
      </label>
      <label v-if="login" class="field"
        >{{ $t("auth.code") }}
        <input
          v-model="credentials.code"
          name="code"
          autocomplete="one-time-code"
        />
      </label>
      <q-btn
        type="submit"
        color="primary"
        no-caps
        :disable="busy || (settingPassword && minimum === undefined)"
        :label="$t(login || settingPassword ? title : 'auth.sendReset')"
      />
      <q-btn
        v-if="settingPassword && minimum === undefined && error"
        flat
        no-caps
        :label="$t('common.refresh')"
        @click="loadPasswordPolicy"
      />
    </form>
    <RouterLink :to="login ? '/passwort' : '/anmelden'">{{
      $t(login ? "auth.forgot" : "auth.login")
    }}</RouterLink>
  </section>
</template>

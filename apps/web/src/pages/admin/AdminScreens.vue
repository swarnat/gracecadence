<script setup lang="ts">
import {
  screenDaysDefault,
  screenDaysRange,
} from "@gemeinde/contracts/screens";
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import Feedback from "../../components/Feedback.vue";
import FormActions from "../../components/FormActions.vue";
import PublicLink from "../../components/public/PublicLink.vue";
import { useConfirm } from "../../confirm";
import { useEntityForm } from "../../entity-form";
import { publicScreen } from "../../public-areas";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { Screen, ScreenInput, ScreenIssued } from "../../types";
import { useAdminStore } from "./store";

const { t } = useI18n();
const session = useSession();
const store = useAdminStore();
const confirm = useConfirm();
const { run, busy, error, notice } = useTask();
const screens = ref<Screen[]>([]);
/** The new screen with its link, which nobody can read again later. */
const issued = ref<ScreenIssued>();

const everywhere = computed(() => session.can("public.publish"));
const campuses = computed(() =>
  store.allCampuses.filter(({ id }) =>
    session.can("public.publish", { campusId: id }),
  ),
);
async function load() {
  screens.value = await result(api.GET("/api/screens"));
}
const empty = (): ScreenInput => ({
  name: "",
  campusId: everywhere.value ? null : (campuses.value[0]?.id ?? null),
  days: screenDaysDefault,
  announcements: false,
});
const form = useEntityForm<Screen, ScreenInput>({
  empty,
  fromItem: ({ name, campusId, days, announcements }) => ({
    name,
    campusId,
    days,
    announcements,
  }),
  create: async (body) => {
    issued.value = await result(api.POST("/api/screens", { body }));
  },
  update: (id, body) =>
    result(api.PUT("/api/screens/{id}", { params: { path: { id } }, body })),
  reload: load,
});
const { draft, id: editedId } = form;
/** Loading would overwrite what somebody typed before. */
const loaded = ref(false);
void run(async () => {
  await store.ensure("directory");
  form.edit();
  loaded.value = true;
  await load();
});
/** Switching the announcements off is always possible. */
const announcementsOffered = computed(
  () =>
    session.modules?.announcements &&
    (session.can("announcement.manage") || draft.value.announcements),
);

async function revoke({ id, name }: Screen) {
  const confirmed = await confirm({
    title: t("screens.revokeTitle", { name }),
    message: t("screens.revokeMessage"),
    action: t("screens.revoke"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.POST("/api/screens/{id}/revoke", { params: { path: { id } } }),
    );
    if (issued.value?.screen.id === id) issued.value = undefined;
    if (editedId.value === id) form.edit();
    await load();
  }, "screens.revoked");
}
</script>

<template>
  <p class="muted">{{ $t("screens.hint") }}</p>
  <Feedback :error="error" :busy="busy" :notice="notice" />
  <div v-if="issued" class="stack">
    <p role="status">
      {{ $t("screens.issued", { name: issued.screen.name }) }}
    </p>
    <PublicLink page :href="publicScreen(issued.token)" />
  </div>
  <p v-if="!screens.length && !busy" class="muted">{{ $t("screens.empty") }}</p>
  <div v-for="item in screens" :key="item.id" class="toolbar">
    <span
      >{{ item.name }}
      <small class="muted"
        >{{ item.campus?.name ?? $t("screens.allCampuses") }} ·
        {{ $t("screens.period", item.days)
        }}<template v-if="item.announcements">
          · {{ $t("screens.withAnnouncements") }}</template
        ></small
      ></span
    >
    <div v-if="!session.readOnly" class="actions">
      <q-btn flat no-caps :label="$t('common.edit')" @click="form.edit(item)" />
      <q-btn
        flat
        no-caps
        :label="$t('screens.revoke')"
        :disable="busy"
        @click="revoke(item)"
      />
    </div>
  </div>
  <form
    v-if="loaded && !session.readOnly"
    class="stack"
    @submit.prevent="run(form.save, 'common.saved')"
  >
    <div class="fields">
      <label class="field"
        >{{ $t("common.name") }}
        <input v-model="draft.name" required maxlength="150" />
      </label>
      <label class="field"
        >{{ $t("screens.campus") }}
        <select v-model="draft.campusId" required>
          <option v-if="everywhere" :value="null">
            {{ $t("screens.allCampuses") }}
          </option>
          <option v-for="{ id, name } in campuses" :key="id" :value="id">
            {{ name }}
          </option>
        </select>
      </label>
      <label class="field"
        >{{ $t("screens.days") }}
        <input
          v-model.number="draft.days"
          type="number"
          required
          :min="screenDaysRange.min"
          :max="screenDaysRange.max"
        />
      </label>
    </div>
    <label v-if="announcementsOffered" class="check"
      ><input v-model="draft.announcements" type="checkbox" />
      {{ $t("screens.announcements") }}</label
    >
    <FormActions
      :label="$t(editedId ? 'common.save' : 'common.add')"
      :busy="busy"
      :cancelable="!!editedId"
      outline
      @cancel="form.edit()"
    />
  </form>
</template>

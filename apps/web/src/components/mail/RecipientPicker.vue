<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useLatest } from "../../latest";
import { takeMailRecipients } from "../../mail-recipients";
import { roleNames } from "../../role-names";
import { useTask } from "../../task";
import type { Group, MessageChannel, Recipient, SavedView } from "../../types";
import Feedback from "../Feedback.vue";
import SearchSelect from "../SearchSelect.vue";

/** Finds people by group, role, saved view or name and selects some of them. */
const props = defineProps<{ channel: MessageChannel }>();
/** Everybody chosen. */
const selected = defineModel<Recipient[]>({ required: true });
const { t } = useI18n();
const { run, error, busy } = useTask();
const groups = ref<Group[]>([]);
const views = ref<SavedView[]>([]);
const people = ref<Recipient[]>([]);
const groupId = ref("");
const role = ref("");
const viewId = ref("");
const search = ref("");
/** People another page wants to write to; they are preselected once. */
const requested = ref(takeMailRecipients());
const unreachable = ref(0);
const letters = computed(() => props.channel === "LETTER");
const roles = computed(() => roleNames(groups.value, groupId.value));
const any = () => ({ id: "", name: t("common.all") });

const ids = computed({
  get: () => selected.value.map(({ id }) => id),
  set: (wanted) => {
    selected.value = people.value.filter(({ id }) => wanted.includes(id));
  },
});
const recipients = useLatest((signal) =>
  result(
    api.GET("/api/mail/recipients", {
      params: {
        query: {
          groupId: groupId.value || undefined,
          role: role.value || undefined,
          viewId: viewId.value || undefined,
          q: search.value || undefined,
          channel: props.channel,
        },
      },
      signal,
    }),
  ),
);
async function loadPeople() {
  const entries = await recipients.run();
  if (!entries) return;
  people.value = entries;
  const wanted = requested.value ?? ids.value;
  ids.value = wanted;
  if (requested.value) unreachable.value = wanted.length - ids.value.length;
  requested.value = undefined;
}
void run(async () => {
  [groups.value, views.value] = await Promise.all([
    result(api.GET("/api/groups")),
    result(api.GET("/api/people/views")),
  ]);
});
watch(groupId, () => {
  if (!roles.value.includes(role.value)) role.value = "";
});
watch(
  [groupId, role, viewId, search, () => props.channel],
  (_, __, onCleanup) => {
    recipients.abort();
    people.value = [];
    selected.value = [];
    unreachable.value = 0;
    const timer = setTimeout(() => void run(loadPeople), 250);
    onCleanup(() => clearTimeout(timer));
  },
  { immediate: true },
);
</script>

<template>
  <div class="stack">
    <Feedback :error="error" :busy="busy" />
    <div class="gp-filter">
      <SearchSelect
        v-model="groupId"
        :label="$t('nav.groups')"
        :choices="[any(), ...groups]"
      />
      <label v-if="roles.length" class="field"
        >{{ $t("person.role") }}
        <select v-model="role">
          <option value="">{{ $t("common.all") }}</option>
          <option v-for="name in roles" :key="name" :value="name">
            {{ name }}
          </option>
        </select>
      </label>
      <SearchSelect
        v-if="views.length"
        v-model="viewId"
        :label="$t('person.view')"
        :choices="[{ id: '', name: $t('common.none') }, ...views]"
      />
      <label class="field"
        >{{ $t("common.search") }} <input v-model="search" type="search"
      /></label>
    </div>
    <div class="actions">
      <q-btn
        flat
        no-caps
        :label="$t('mail.selectAll')"
        :disable="busy || !people.length"
        @click="selected = people"
      />
      <span class="muted">{{
        $t("mail.selected", { count: selected.length })
      }}</span>
    </div>
    <p v-if="unreachable" class="muted" role="status">
      {{ $t("mail.unreachable", { count: unreachable }) }}
    </p>
    <p v-if="!people.length && !busy" class="muted">{{ $t("common.empty") }}</p>
    <div class="grid recipients">
      <label v-for="person in people" :key="person.id" class="check"
        ><input v-model="ids" type="checkbox" :value="person.id" />{{
          person.firstName
        }}
        {{ person.lastName }}
        <small v-if="!letters" class="muted">{{ person.email }}</small>
        <small v-else-if="!person.hasAddress" class="muted">{{
          $t("mail.withoutAddress")
        }}</small></label
      >
    </div>
  </div>
</template>

<style scoped>
.recipients {
  max-height: 260px;
  overflow: auto;
}
label small {
  overflow-wrap: anywhere;
}
</style>

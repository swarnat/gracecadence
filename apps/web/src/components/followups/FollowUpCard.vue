<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import { berlinDay, dateTime, formatDay } from "../../date";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { FollowUp, PersonLabel } from "../../types";
import Feedback from "../Feedback.vue";
import FollowUpDialog from "./FollowUpDialog.vue";
import FollowUpStepDialog from "./FollowUpStepDialog.vue";

const props = defineProps<{
  followUp: FollowUp;
  /** Names the person, unless the page is about them. */
  showPerson?: boolean;
}>();
/** Something changed; `message` says what, if it is worth a notice. */
const emit = defineEmits<{ changed: [message: string] }>();
const { t } = useI18n();
const session = useSession();
const confirm = useConfirm();
const { run, busy, error } = useTask();
const open = ref<"edit" | "complete" | "postpone">();

const nameOf = ({ firstName, lastName }: PersonLabel) =>
  `${firstName} ${lastName}`;
const due = computed(() => {
  const { completedAt, dueOn } = props.followUp;
  if (completedAt) return t("followUps.doneOn", { at: dateTime(completedAt) });
  return t(dueOn < berlinDay() ? "followUps.overdue" : "followUps.due", {
    day: formatDay(dueOn),
  });
});
const editable = computed(() => props.followUp.canEdit && !session.readOnly);

function changed(message: string) {
  open.value = undefined;
  emit("changed", message);
}
const take = () =>
  run(async () => {
    const { id, title, note, dueOn, revision } = props.followUp;
    const responsibleId = session.actor?.personId ?? null;
    await result(
      api.PATCH("/api/follow-ups/{id}", {
        params: { path: { id } },
        body: { title, note, dueOn, revision, responsibleId },
      }),
    );
    changed("common.saved");
  });
async function remove() {
  const { id, title } = props.followUp;
  const confirmed = await confirm({
    title: t("followUps.deleteTitle"),
    message: t("followUps.deleteMessage", { title }),
    action: t("common.delete"),
    danger: true,
  });
  if (!confirmed) return;
  await run(async () => {
    await result(
      api.DELETE("/api/follow-ups/{id}", { params: { path: { id } } }),
    );
    changed("followUps.deleted");
  });
}
</script>

<template>
  <article class="card" :aria-label="followUp.title">
    <div>
      <h3>{{ followUp.title }}</h3>
      <p class="small muted">
        {{ due }} ·
        {{
          $t("followUps.takenBy", {
            name: followUp.responsible
              ? nameOf(followUp.responsible)
              : $t("followUps.noResponsible"),
          })
        }}
      </p>
    </div>
    <Feedback :error="error" :busy="busy" />
    <p v-if="showPerson">
      <RouterLink
        v-if="followUp.personVisible"
        :to="'/personen/' + followUp.person.id"
        >{{
          $t("followUps.about", { name: nameOf(followUp.person) })
        }}</RouterLink
      >
      <template v-else>{{
        $t("followUps.about", { name: nameOf(followUp.person) })
      }}</template>
    </p>
    <p v-if="followUp.contact" class="contact">
      <a
        v-if="followUp.contact.email"
        :href="'mailto:' + followUp.contact.email"
        >{{ followUp.contact.email }}</a
      >
      <a
        v-if="followUp.contact.phone"
        :href="'tel:' + followUp.contact.phone"
        >{{ followUp.contact.phone }}</a
      >
    </p>
    <p v-if="followUp.possibleDuplicates.length">
      {{ $t("followUps.duplicates") }}
      <template
        v-for="(match, index) in followUp.possibleDuplicates"
        :key="match.id"
        ><template v-if="index">, </template
        ><RouterLink :to="'/personen/' + match.id">{{
          nameOf(match)
        }}</RouterLink></template
      >
    </p>
    <p v-if="followUp.note" class="text">{{ followUp.note }}</p>
    <div v-if="followUp.result">
      <strong>{{ $t("followUps.result") }}</strong>
      <p class="text">{{ followUp.result }}</p>
    </div>
    <div v-if="editable || followUp.canManage" class="actions">
      <q-btn
        v-if="followUp.canManage && !session.readOnly"
        flat
        no-caps
        color="negative"
        :label="$t('common.delete')"
        :disable="busy"
        @click="remove"
      />
      <template v-if="editable">
        <q-btn
          flat
          no-caps
          :label="$t('common.edit')"
          :aria-label="$t('followUps.editLabel', { title: followUp.title })"
          @click="open = 'edit'"
        />
        <q-btn
          flat
          no-caps
          :label="$t('followUps.postpone')"
          @click="open = 'postpone'"
        />
        <q-btn
          v-if="followUp.canManage && !followUp.responsible"
          outline
          no-caps
          color="primary"
          :label="$t('followUps.take')"
          :disable="busy"
          @click="take"
        />
        <q-btn
          outline
          no-caps
          color="primary"
          :label="$t('followUps.complete')"
          @click="open = 'complete'"
        />
      </template>
    </div>
    <FollowUpDialog
      v-if="open === 'edit'"
      :follow-up="followUp"
      @saved="changed('common.saved')"
      @close="open = undefined"
    />
    <FollowUpStepDialog
      v-else-if="open"
      :follow-up="followUp"
      :step="open"
      @saved="
        changed(open === 'complete' ? 'followUps.completed' : 'common.saved')
      "
      @close="open = undefined"
    />
  </article>
</template>

<style scoped>
.card {
  display: grid;
  gap: var(--space-2);
}
.card p {
  margin: 0;
}
.contact {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.text {
  overflow-wrap: anywhere;
  white-space: pre-line;
}
</style>

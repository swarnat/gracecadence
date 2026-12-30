<script setup lang="ts">
import SearchSelect from "../components/SearchSelect.vue";
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import { useSession } from "../session";
import { useTask } from "../task";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";
import FormActions from "../components/FormActions.vue";
import { useEntityForm } from "../entity-form";
import { useLatest } from "../latest";
import { takeMailRecipients } from "../mail-recipients";
import type {
  Group,
  MailTemplate,
  MailTemplateInput,
  Recipient,
} from "../types";
const session = useSession();
const { run, error, busy, notice } = useTask();
const { t } = useI18n();
const confirm = useConfirm();
const groups = ref<Group[]>([]);
const people = ref<Recipient[]>([]);
const templates = ref<MailTemplate[]>([]);
const groupId = ref("");
const search = ref("");
const selected = ref<string[]>([]);
const templateId = ref("");
const subject = ref("");
const message = ref("");
/** People another page wants to write to; they are preselected once. */
const requested = ref(takeMailRecipients());
const unreachable = ref(0);
const writable = computed(() => !session.readOnly);
const placeholders = {
  first: "{{Vorname}}",
  last: "{{Nachname}}",
  email: "{{Email}}",
};

const recipients = useLatest((signal) =>
  result(
    api.GET("/api/mail/recipients", {
      params: {
        query: {
          groupId: groupId.value || undefined,
          q: search.value || undefined,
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
  const wanted = requested.value ?? selected.value;
  selected.value = wanted.filter((personId) =>
    entries.some((person) => person.id === personId),
  );
  if (requested.value)
    unreachable.value = wanted.length - selected.value.length;
  requested.value = undefined;
}
async function loadTemplates() {
  templates.value = await result(api.GET("/api/mail/templates"));
}
void run(async () => {
  groups.value = await result(api.GET("/api/groups"));
  await loadTemplates();
});
watch(
  [groupId, search],
  (_, __, onCleanup) => {
    recipients.abort();
    people.value = [];
    selected.value = [];
    unreachable.value = 0;
    if (!session.has("mail.send")) return;
    const timer = setTimeout(() => void run(loadPeople), 250);
    onCleanup(() => clearTimeout(timer));
  },
  { immediate: true },
);

function send() {
  if (busy.value || !selected.value.length) return;
  return run(async () => {
    await result(
      api.POST("/api/mail/messages", {
        body: {
          groupId: groupId.value || undefined,
          personIds: selected.value,
          templateId: templateId.value || undefined,
          subject: subject.value || undefined,
          text: message.value || undefined,
        },
      }),
    );
    subject.value = "";
    message.value = "";
    selected.value = [];
    templateId.value = "";
  }, "mail.sent");
}
function chooseTemplate() {
  const item = templates.value.find((item) => item.id === templateId.value);
  subject.value = item?.subject ?? "";
  message.value = item?.text ?? "";
}
const {
  id: editTemplateId,
  draft: template,
  edit: beginTemplate,
  save,
} = useEntityForm<MailTemplate, MailTemplateInput>({
  empty: () => ({ name: "", subject: "", text: "" }),
  fromItem: ({ name, subject, text }) => ({ name, subject, text }),
  create: (body) => result(api.POST("/api/mail/templates", { body })),
  update: (id, body) =>
    result(
      api.PATCH("/api/mail/templates/{id}", { params: { path: { id } }, body }),
    ),
  reload: loadTemplates,
});
function saveTemplate() {
  return run(save, "common.saved");
}
async function archive({ id, name }: MailTemplate) {
  const confirmed = await confirm({
    title: t("mail.archiveTitle"),
    message: t("mail.archiveMessage", { name }),
    action: t("common.archive"),
    danger: true,
  });
  if (!confirmed) return;
  return run(async () => {
    await result(
      api.PATCH("/api/mail/templates/{id}", {
        params: { path: { id } },
        body: { archived: true },
      }),
    );
    if (templateId.value === id) {
      templateId.value = "";
      chooseTemplate();
    }
    await loadTemplates();
  }, "common.saved");
}
</script>

<template>
  <PageHeading :title="$t('mail.title')" :summary="$t('mail.summary')" />
  <div class="stack">
    <Feedback :error="error" :busy="busy" :notice="notice" />
    <section v-if="session.has('mail.send')" class="panel stack">
      <div class="fields">
        <SearchSelect
          v-model="groupId"
          :label="$t('nav.groups')"
          :choices="[{ id: '', name: $t('common.all') }, ...groups]"
        />
        <form class="actions" @submit.prevent="run(loadPeople)">
          <label class="field"
            >{{ $t("common.search") }}
            <input v-model="search" type="search" /></label
          ><q-btn
            outline
            color="primary"
            type="submit"
            no-caps
            :label="$t('common.search')"
          />
        </form>
      </div>
      <form class="stack" @submit.prevent="send">
        <h2>{{ $t("mail.recipients") }}</h2>
        <div class="actions">
          <q-btn
            flat
            no-caps
            :label="$t('mail.selectAll')"
            :disable="busy || !people.length"
            @click="selected = people.map((person) => person.id)"
          />
          <span class="muted">{{
            $t("mail.selected", { count: selected.length })
          }}</span>
        </div>
        <p v-if="unreachable" class="muted" role="status">
          {{ $t("mail.unreachable", { count: unreachable }) }}
        </p>
        <div class="grid recipients">
          <label v-for="person in people" :key="person.id" class="check"
            ><input v-model="selected" type="checkbox" :value="person.id" />{{
              person.firstName
            }}
            {{ person.lastName }}
            <small class="muted">{{ person.email }}</small></label
          >
        </div>
        <label class="field"
          >{{ $t("mail.template") }}
          <select v-model="templateId" @change="chooseTemplate">
            <option value="">{{ $t("common.none") }}</option>
            <option v-for="item in templates" :key="item.id" :value="item.id">
              {{ item.name }}
            </option>
          </select></label
        >
        <label class="field"
          >{{ $t("mail.subject") }}
          <input
            v-model="subject"
            required
            maxlength="150"
            :readonly="!writable"
        /></label>
        <label class="field"
          >{{ $t("mail.text") }}
          <textarea
            v-model="message"
            required
            maxlength="10000"
            :readonly="!writable"
          />
        </label>
        <p class="muted">{{ $t("mail.placeholders", placeholders) }}</p>
        <div v-if="writable">
          <q-btn
            type="submit"
            no-caps
            color="primary"
            :label="$t('mail.send')"
            :disable="busy || !selected.length"
          />
        </div>
      </form>
    </section>
    <section v-if="session.has('mail.template.manage')" class="panel stack">
      <h2>{{ $t("mail.templates") }}</h2>
      <div v-for="item in templates" :key="item.id" class="toolbar">
        <span>{{ item.name }}</span>
        <div v-if="writable" class="actions">
          <q-btn
            flat
            no-caps
            :label="$t('common.edit')"
            @click="beginTemplate(item)"
          /><q-btn
            flat
            no-caps
            :label="$t('common.archive')"
            @click="archive(item)"
          />
        </div>
      </div>
      <form v-if="writable" class="stack" @submit.prevent="saveTemplate">
        <label class="field"
          >{{ $t("common.name") }}
          <input v-model="template.name" required maxlength="150"
        /></label>
        <label class="field"
          >{{ $t("mail.subject") }}
          <input v-model="template.subject" required maxlength="150"
        /></label>
        <label class="field"
          >{{ $t("mail.text") }}
          <textarea v-model="template.text" required maxlength="10000" />
        </label>
        <FormActions
          :label="$t(editTemplateId ? 'common.save' : 'common.add')"
          :busy="busy"
          :cancelable="!!editTemplateId"
          @cancel="beginTemplate()"
        />
      </form>
    </section>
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

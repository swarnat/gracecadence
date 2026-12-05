<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { dto } from "@gemeinde/shared";
import type { z } from "zod";
import { api, result } from "../api";
import { useSession } from "../session";
import { useTask } from "../task";
import PageHeading from "../components/PageHeading.vue";
import Feedback from "../components/Feedback.vue";

type Template = z.infer<typeof dto.mailTemplate>;
const session = useSession();
const { run, error, busy, notice } = useTask();
const groups = ref<z.infer<typeof dto.group>[]>([]);
const people = ref<z.infer<typeof dto.recipient>[]>([]);
const templates = ref<Template[]>([]);
const groupId = ref("");
const search = ref("");
const selected = ref<string[]>([]);
const templateId = ref("");
const subject = ref("");
const message = ref("");
const template = ref<z.infer<typeof dto.mailTemplateInput>>({
  name: "",
  subject: "",
  text: "",
});
const editTemplateId = ref("");
const writable = computed(() => !session.actor?.simulation);
const placeholders = {
  first: "{{Vorname}}",
  last: "{{Nachname}}",
  email: "{{Email}}",
};

let recipientRequest = 0;
async function loadPeople() {
  const request = ++recipientRequest;
  const id = groupId.value;
  const q = search.value;
  const entries = await result(
    api.GET("/api/mail/recipients", {
      params: { query: { groupId: id || undefined, q: q || undefined } },
    }),
  );
  if (
    request !== recipientRequest ||
    id !== groupId.value ||
    q !== search.value
  )
    return;
  people.value = entries;
  selected.value = selected.value.filter((personId) =>
    entries.some((person) => person.id === personId),
  );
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
    recipientRequest++;
    people.value = [];
    selected.value = [];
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
function beginTemplate(item?: Template) {
  editTemplateId.value = item?.id ?? "";
  template.value = item
    ? { name: item.name, subject: item.subject, text: item.text }
    : { name: "", subject: "", text: "" };
}
function saveTemplate() {
  return run(async () => {
    if (editTemplateId.value)
      await result(
        api.PATCH("/api/mail/templates/{id}", {
          params: { path: { id: editTemplateId.value } },
          body: template.value,
        }),
      );
    else
      await result(api.POST("/api/mail/templates", { body: template.value }));
    beginTemplate();
    await loadTemplates();
  }, "common.saved");
}
function archive(id: string) {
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
        <label class="field"
          >{{ $t("nav.groups") }}
          <select v-model="groupId">
            <option value="">{{ $t("common.all") }}</option>
            <option v-for="group in groups" :key="group.id" :value="group.id">
              {{ group.name }}
            </option>
          </select></label
        >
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
        </div>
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
            @click="archive(item.id)"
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
        <div class="actions">
          <q-btn
            type="submit"
            no-caps
            color="primary"
            :label="$t(editTemplateId ? 'common.save' : 'common.add')"
            :disable="busy"
          /><q-btn
            v-if="editTemplateId"
            flat
            no-caps
            :label="$t('common.cancel')"
            @click="beginTemplate()"
          />
        </div>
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

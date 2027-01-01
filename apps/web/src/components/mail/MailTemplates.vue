<script setup lang="ts">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../../api";
import { useConfirm } from "../../confirm";
import { useEntityForm } from "../../entity-form";
import { useSession } from "../../session";
import { useTask } from "../../task";
import type { MailTemplate, MailTemplateInput } from "../../types";
import Feedback from "../Feedback.vue";
import FormActions from "../FormActions.vue";

/** Maintains the templates that messages, letters and routines start from. */
const props = defineProps<{
  templates: MailTemplate[];
  /** Loads the templates again after a change. */
  reload: () => Promise<void>;
}>();
const session = useSession();
const { t } = useI18n();
const confirm = useConfirm();
const { run, error, busy, notice } = useTask();
const writable = computed(() => !session.readOnly);
const reload = () => props.reload();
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
  reload,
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
    await reload();
  }, "common.saved");
}
</script>

<template>
  <section class="panel stack">
    <h2>{{ $t("mail.templates") }}</h2>
    <Feedback :error="error" :busy="busy" :notice="notice" />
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
</template>

<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { api, result } from "../api";
import { useConfirm } from "../confirm";
import { useTask } from "../task";
import Feedback from "./Feedback.vue";
import FormActions from "./FormActions.vue";
import FormDialog from "./FormDialog.vue";
import type {
  EventTemplateInput,
  EventTemplateOptions,
  EventTemplateView,
} from "../types";
const props = defineProps<{ groupId: string; writable: boolean }>();
const entries = ref<EventTemplateView[]>([]);
const options = ref<EventTemplateOptions>();
const form = ref<EventTemplateInput & { id?: string }>();
const { run, busy, error, notice } = useTask();
const { t } = useI18n();
const confirm = useConfirm();
async function load() {
  entries.value = await result(
    api.GET("/api/event-groups/{id}/templates", {
      params: { path: { id: props.groupId } },
    }),
  );
}
void run(async () => {
  options.value = await result(
    api.GET("/api/event-groups/{id}/templates/options", {
      params: { path: { id: props.groupId } },
    }),
  );
  await load();
});
function open(entry?: EventTemplateView) {
  form.value = entry
    ? {
        ...entry,
        services: entry.services.map((service) => ({ ...service })),
        resourceIds: [...entry.resourceIds],
      }
    : {
        name: "",
        venueId: options.value?.venues[0]?.id ?? "",
        eventTypeId: options.value?.eventTypes[0]?.id ?? "",
        durationMinutes: 60,
        services: [],
        resourceIds: [],
      };
}
function save() {
  return run(async () => {
    if (!form.value) return;
    const { id: templateId, ...body } = form.value;
    if (templateId)
      await result(
        api.PATCH("/api/event-groups/{id}/templates/{templateId}", {
          params: { path: { id: props.groupId, templateId } },
          body,
        }),
      );
    else
      await result(
        api.POST("/api/event-groups/{id}/templates", {
          params: { path: { id: props.groupId } },
          body,
        }),
      );
    form.value = undefined;
    await load();
  }, "common.saved");
}
async function archive({ id: templateId, name }: EventTemplateView) {
  const confirmed = await confirm({
    title: t("templates.archiveTitle"),
    message: t("templates.archiveMessage", { name }),
    action: t("common.archive"),
    danger: true,
  });
  if (!confirmed) return;
  return run(async () => {
    await result(
      api.PATCH("/api/event-groups/{id}/templates/{templateId}/archive", {
        params: { path: { id: props.groupId, templateId } },
      }),
    );
    await load();
  }, "common.saved");
}
</script>

<template>
  <section class="panel stack">
    <div class="toolbar">
      <h2>{{ $t("templates.title") }}</h2>
      <q-btn
        v-if="writable && options"
        outline
        color="primary"
        no-caps
        :label="$t('templates.add')"
        @click="open()"
      />
    </div>
    <Feedback :busy="busy" :error="error" :notice="notice" />
    <p v-if="!entries.length && !busy" class="muted">
      {{ $t("templates.empty") }}
    </p>
    <article v-for="entry in entries" :key="entry.id" class="toolbar">
      <div>
        <h3>{{ entry.name }}</h3>
        <span class="muted"
          >{{
            options?.eventTypes.find(({ id }) => id === entry.eventTypeId)?.name
          }}
          ·
          {{ $t("templates.minutes", { count: entry.durationMinutes }) }}</span
        >
      </div>
      <div v-if="writable" class="actions">
        <q-btn
          flat
          no-caps
          :label="$t('common.edit')"
          @click="open(entry)"
        /><q-btn
          flat
          no-caps
          :label="$t('common.archive')"
          @click="archive(entry)"
        />
      </div>
    </article>
  </section>
  <FormDialog
    :busy="busy"
    :model-value="!!form"
    @update:model-value="form = undefined"
    ><q-card v-if="form && options" class="dialog-panel stack">
      <form class="stack" @submit.prevent="save">
        <h2>{{ $t(form.id ? "common.edit" : "templates.add") }}</h2>
        <Feedback :busy="busy" :error="error" />
        <label class="field"
          >{{ $t("templates.name")
          }}<input v-model="form.name" maxlength="150" required
        /></label>
        <label class="field"
          >{{ $t("templates.type")
          }}<select v-model="form.eventTypeId" required>
            <option
              v-for="entry in options.eventTypes"
              :key="entry.id"
              :value="entry.id"
            >
              {{ entry.name }}
            </option>
          </select></label
        >
        <div class="fields">
          <label class="field"
            >{{ $t("templates.duration")
            }}<input
              v-model.number="form.durationMinutes"
              type="number"
              min="1"
              max="10080"
              required
          /></label>
          <label class="field"
            >{{ $t("calendar.venue")
            }}<select v-model="form.venueId" required>
              <option
                v-for="entry in options.venues"
                :key="entry.id"
                :value="entry.id"
              >
                {{ entry.name }}
              </option>
            </select></label
          >
        </div>
        <fieldset class="stack series-fields">
          <legend>{{ $t("templates.services") }}</legend>
          <div
            v-for="(row, index) in form.services"
            :key="index"
            class="fields"
          >
            <label class="field"
              >{{ $t("service.service")
              }}<select v-model="row.serviceId" required>
                <option value="">{{ $t("common.choose") }}</option>
                <option
                  v-for="entry in options.services"
                  :key="entry.id"
                  :value="entry.id"
                >
                  {{ entry.name }}
                </option>
              </select></label
            >
            <label class="field"
              >{{ $t("service.count")
              }}<input
                v-model.number="row.count"
                type="number"
                min="1"
                max="50"
                required
            /></label>
            <q-btn
              flat
              no-caps
              :label="$t('common.remove')"
              @click="form.services.splice(index, 1)"
            />
          </div>
          <q-btn
            outline
            color="primary"
            no-caps
            :label="$t('common.add')"
            @click="form.services.push({ serviceId: '', count: 1 })"
          />
        </fieldset>
        <fieldset v-if="options.resources.length" class="stack series-fields">
          <legend>{{ $t("templates.resources") }}</legend>
          <label
            v-for="entry in options.resources"
            :key="entry.id"
            class="check"
            ><input
              v-model="form.resourceIds"
              type="checkbox"
              :value="entry.id"
            />
            {{ entry.name }}</label
          >
        </fieldset>
        <FormActions
          :label="$t('common.save')"
          :busy="busy"
          cancelable
          @cancel="form = undefined"
        />
      </form> </q-card
  ></FormDialog>
</template>

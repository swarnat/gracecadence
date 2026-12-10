<script setup lang="ts">
import { ref } from "vue";
type Named = { id: string; name: string; archivedAt: string | null };
defineProps<{
  title?: string;
  records: Named[];
  writable: boolean;
  busy: boolean;
}>();
const emit = defineEmits<{
  name: [name: string, id?: string];
  archive: [id: string, archive: boolean];
}>();
const name = ref("");
const id = ref("");
function save() {
  emit("name", name.value, id.value || undefined);
  name.value = "";
  id.value = "";
}
</script>

<template>
  <section :class="title ? 'panel stack' : 'stack'">
    <h2 v-if="title">{{ title }}</h2>
    <p v-if="!records.length" class="muted">{{ $t("common.empty") }}</p>
    <div v-for="item in records" :key="item.id" class="toolbar">
      <span
        >{{ item.name }}
        <small v-if="item.archivedAt" class="pill ARCHIVED">{{
          $t("common.archived")
        }}</small></span
      >
      <div v-if="writable" class="actions">
        <q-btn
          flat
          no-caps
          :label="$t('common.edit')"
          @click="
            id = item.id;
            name = item.name;
          "
        />
        <q-btn
          flat
          no-caps
          :label="$t(item.archivedAt ? 'common.restore' : 'common.archive')"
          @click="emit('archive', item.id, !item.archivedAt)"
        />
      </div>
    </div>
    <form v-if="writable" class="stack" @submit.prevent="save">
      <label class="field"
        >{{ $t("common.name") }} <input v-model="name" required maxlength="150"
      /></label>
      <div class="actions">
        <q-btn
          color="primary"
          outline
          type="submit"
          no-caps
          :label="$t(id ? 'common.save' : 'common.add')"
          :disable="busy"
        /><q-btn
          v-if="id"
          flat
          no-caps
          :label="$t('common.cancel')"
          @click="
            id = '';
            name = '';
          "
        />
      </div>
    </form>
  </section>
</template>

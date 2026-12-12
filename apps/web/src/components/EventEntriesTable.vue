<script setup lang="ts">
import { displayValue } from "../event-fields";
import type { EventEntry, EventField } from "../types";

/** Paged list of the entries of an event, for example participants. */
defineProps<{
  label: string;
  entries: EventEntry[];
  columns: EventField[];
  page: number;
  hasMore: boolean;
  editable: boolean;
  busy: boolean;
}>();
const archived = defineModel<boolean>("archived", { required: true });
const emit = defineEmits<{
  open: [id: string];
  add: [];
  page: [page: number];
}>();
</script>

<template>
  <section class="panel stack" aria-labelledby="event-data-entries">
    <div class="toolbar">
      <h2 id="event-data-entries">{{ label }}</h2>
      <div v-if="editable" class="actions">
        <label class="check">
          <input
            v-model="archived"
            type="checkbox"
            :disabled="busy"
            @change="emit('page', 1)"
          />
          {{ $t("events.data.showArchive") }}
        </label>
        <q-btn
          unelevated
          no-caps
          color="primary"
          :label="$t('events.data.addEntry')"
          :disable="busy"
          @click="emit('add')"
        />
      </div>
    </div>
    <div v-if="entries.length" class="table-scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">{{ $t("events.data.entryTitle") }}</th>
            <th v-for="column in columns" :key="column.id" scope="col">
              {{ column.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in entries" :key="entry.id">
            <th scope="row">
              <button
                type="button"
                class="entry-link"
                :disabled="busy"
                @click="emit('open', entry.id)"
              >
                {{ entry.title }}
              </button>
            </th>
            <td v-for="column in columns" :key="column.id">
              {{ displayValue(column.kind, entry.values[column.id]) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-else-if="!busy" class="muted">
      {{
        $t(archived ? "events.data.noArchivedEntries" : "events.data.noEntries")
      }}
    </p>
    <div v-if="page > 1 || hasMore" class="actions">
      <q-btn
        flat
        no-caps
        :label="$t('events.data.previousPage')"
        :disable="busy || page === 1"
        @click="emit('page', page - 1)"
      />
      <span class="small" aria-live="polite">{{
        $t("events.data.page", { page })
      }}</span>
      <q-btn
        flat
        no-caps
        :label="$t('events.data.nextPage')"
        :disable="busy || !hasMore"
        @click="emit('page', page + 1)"
      />
    </div>
  </section>
</template>

<style scoped>
.entry-link {
  background: none;
  border: 0;
  padding: 0;
  color: var(--primary);
  text-decoration: underline;
  cursor: pointer;
  text-align: left;
}
td {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  min-width: 8rem;
  max-width: 22rem;
}
</style>

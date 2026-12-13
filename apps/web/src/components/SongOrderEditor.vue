<script setup lang="ts">
import { arrangementInput } from "@gemeinde/contracts/songs";
import { computed, ref } from "vue";
import type { SongDetail } from "../types";

const props = defineProps<{ song: SongDetail }>();
const order = defineModel<string[] | undefined>();
const marker = ref("");
const entries = computed(() => order.value ?? []);
const orderLabel = arrangementInput.shape.verseOrder.unwrap().element;
const selectable = computed(() =>
  props.song.sections.flatMap((section) =>
    section.marker && section.marker.length <= 512 ? [section.marker] : [],
  ),
);
const known = computed(() => {
  const references = new Map<string, boolean>();
  for (const { kind, label } of props.song.sections) {
    if (label === null) continue;
    const key = label.trim().toLowerCase();
    if (!key) continue;
    const safe = !/[,\p{Cc}\p{Zl}\p{Zp}]/u.test(label);
    for (const reference of kind === "custom" ? [key, "$$m=" + key] : [key])
      references.set(reference, safe && !references.has(reference));
  }
  return references;
});

function isKnown(label: string) {
  return (
    known.value.get(label.trim().toLowerCase()) === true &&
    orderLabel.safeParse(label).success
  );
}

function add() {
  if (marker.value && entries.value.length < 500)
    order.value = [...entries.value, marker.value];
}

function move(index: number, offset: number) {
  const target = index + offset;
  const next = [...entries.value];
  const entry = next[index];
  if (entry === undefined || target < 0 || target >= next.length) return;
  next.splice(index, 1);
  next.splice(target, 0, entry);
  order.value = next;
}

function remove(index: number) {
  order.value = entries.value.filter((_, position) => position !== index);
}

function restore() {
  order.value = props.song.originalVerseOrder.map(({ label }) => label);
}
</script>

<template>
  <fieldset class="song-order-editor">
    <legend>{{ $t("songs.order.title") }}</legend>
    <div v-if="selectable.length" class="song-order-add">
      <select v-model="marker" :aria-label="$t('songs.order.choose')">
        <option value="">{{ $t("songs.order.placeholder") }}</option>
        <option v-for="option in selectable" :key="option" :value="option">
          {{ option }}
        </option>
      </select>
      <q-btn
        outline
        dense
        no-caps
        color="primary"
        :label="$t('songs.order.add')"
        :aria-label="$t('songs.order.addSection')"
        :disable="!marker || entries.length >= 500"
        @click="add"
      />
    </div>
    <p v-else class="small muted">
      {{ $t("songs.order.noMarkers") }}
    </p>
    <ol
      v-if="entries.length"
      class="song-order-entries"
      :aria-label="$t('songs.order.edit')"
    >
      <li v-for="(label, index) in entries" :key="index">
        <span class="song-order-number">{{ index + 1 }}.</span>
        <span class="song-order-label">
          <span>{{ label || $t("songs.order.emptyEntry") }}</span>
          <span
            v-if="!isKnown(label)"
            class="song-order-warning"
            :title="$t('songs.order.ambiguous')"
            >{{ $t("songs.order.ambiguousWarning") }}</span
          >
        </span>
        <span class="song-order-buttons">
          <q-btn
            flat
            dense
            round
            size="sm"
            label="↑"
            :aria-label="$t('songs.order.up', { number: index + 1 })"
            :disable="index === 0"
            @click="move(index, -1)"
          />
          <q-btn
            flat
            dense
            round
            size="sm"
            label="↓"
            :aria-label="$t('songs.order.down', { number: index + 1 })"
            :disable="index === entries.length - 1"
            @click="move(index, 1)"
          />
          <q-btn
            flat
            dense
            round
            size="sm"
            label="×"
            :aria-label="$t('songs.order.remove', { number: index + 1 })"
            @click="remove(index)"
          />
        </span>
      </li>
    </ol>
    <p v-else class="small muted">{{ $t("songs.order.none") }}</p>
    <p v-if="entries.length >= 500" class="small song-order-warning">
      {{ $t("songs.order.limit") }}
    </p>
    <div class="song-order-footer">
      <q-btn
        flat
        dense
        no-caps
        size="sm"
        :label="$t('songs.order.clear')"
        :disable="!entries.length"
        @click="order = []"
      />
      <q-btn
        v-if="song.originalVerseOrder.length"
        flat
        dense
        no-caps
        size="sm"
        :label="$t('songs.order.restore')"
        @click="restore"
      />
    </div>
  </fieldset>
</template>

<style scoped>
.song-order-editor {
  display: grid;
  gap: var(--space-2);
  min-inline-size: 0;
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
  margin: 0;
  padding: var(--space-2) var(--space-3) var(--space-1);
}
legend {
  font: var(--type-label);
  padding-inline: var(--space-1);
}
.song-order-editor p {
  margin: 0;
}
.song-order-add {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}
.song-order-add select {
  flex: 1 1 auto;
  min-height: 32px;
  padding-block: var(--space-1);
}
.song-order-add .q-btn {
  flex: none;
  padding-inline: var(--space-2);
}
.song-order-entries {
  list-style: none;
  margin: 0;
  padding: 0;
  max-block-size: 16rem;
  overflow-y: auto;
}
.song-order-entries li {
  display: grid;
  grid-template-columns: 2ch 1fr auto;
  gap: var(--space-2);
  align-items: center;
  min-block-size: 28px;
  padding-inline: var(--space-1);
  border-radius: var(--radius-md);
}
.song-order-entries li:nth-child(odd) {
  background: var(--surface-2);
}
.song-order-number {
  color: var(--text-2);
  font: var(--type-small);
  text-align: end;
}
.song-order-label {
  min-inline-size: 0;
  overflow-wrap: anywhere;
}
.song-order-buttons {
  display: flex;
  color: var(--text-2);
}
.song-order-warning {
  color: var(--warning);
  font: var(--type-caption);
  margin-inline-start: var(--space-1);
}
.song-order-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  color: var(--text-2);
}
</style>

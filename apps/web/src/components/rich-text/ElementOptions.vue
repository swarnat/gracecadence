<script setup lang="ts">
import {
  richTextImagePlace,
  richTextImageWidth,
  richTextTone,
} from "@gemeinde/contracts/rich-text";
import type { Editor } from "@tiptap/vue-3";
import { computed } from "vue";
import type { ButtonAttrs, GalleryAttrs, ImageAttrs } from "./elements";

/** Settings of the element that the cursor is in, below the toolbar. */
const props = defineProps<{ editor: Editor }>();
const emit = defineEmits<{ button: [attrs: ButtonAttrs] }>();

/** The attributes of an element while the cursor is in it. */
type Attrs = {
  image: ImageAttrs;
  gallery: GalleryAttrs;
  linkButton: ButtonAttrs;
  callout: { tone: string };
};
const attrsOf = <Type extends keyof Attrs>(type: Type) =>
  props.editor.isActive(type)
    ? (props.editor.getAttributes(type) as Attrs[Type])
    : undefined;
const image = computed(() => attrsOf("image"));
const gallery = computed(() => attrsOf("gallery"));
const button = computed(() => attrsOf("linkButton"));
const callout = computed(() => attrsOf("callout"));
const table = computed(() => props.editor.isActive("table"));
const columns = computed(() => props.editor.isActive("columns"));

const change = (type: string, attrs: object) =>
  props.editor.commands.updateAttributes(type, attrs);
const valueOf = ({ target }: Event) =>
  target instanceof HTMLInputElement || target instanceof HTMLSelectElement
    ? target.value
    : "";
function describe(index: number, alt: string) {
  const images = gallery.value?.images.map((entry, position) =>
    position === index ? { ...entry, alt } : entry,
  );
  change("gallery", { images });
}
const run = (
  step: (chain: ReturnType<Editor["chain"]>) => ReturnType<Editor["chain"]>,
) => step(props.editor.chain().focus()).run();
const tableTools = [
  { key: "addRow", step: (chain) => chain.addRowAfter() },
  { key: "addColumn", step: (chain) => chain.addColumnAfter() },
  { key: "deleteRow", step: (chain) => chain.deleteRow() },
  { key: "deleteColumn", step: (chain) => chain.deleteColumn() },
  { key: "headerRow", step: (chain) => chain.toggleHeaderRow() },
  { key: "deleteTable", step: (chain) => chain.deleteTable() },
] satisfies { key: string; step: Parameters<typeof run>[0] }[];
const removeSelected = () => run((chain) => chain.deleteSelection());
</script>

<template>
  <div
    v-if="image || gallery || button || callout || table || columns"
    class="options"
    role="group"
    :aria-label="$t('richText.options')"
    @keydown.enter.prevent
  >
    <template v-if="image">
      <label class="field"
        >{{ $t("richText.width") }}
        <select
          :value="image.width"
          @change="change('image', { width: valueOf($event) })"
        >
          <option
            v-for="width in richTextImageWidth.options"
            :key="width"
            :value="width"
          >
            {{ $t("richText.widths." + width) }}
          </option>
        </select></label
      >
      <label class="field"
        >{{ $t("richText.place") }}
        <select
          :value="image.place"
          @change="change('image', { place: valueOf($event) })"
        >
          <option
            v-for="place in richTextImagePlace.options"
            :key="place"
            :value="place"
          >
            {{ $t("richText.places." + place) }}
          </option>
        </select></label
      >
      <label class="field"
        >{{ $t("richText.caption") }}
        <input
          :value="image.caption"
          maxlength="300"
          @input="change('image', { caption: valueOf($event) })"
      /></label>
      <label class="field"
        >{{ $t("richText.alt") }}
        <input
          :value="image.alt"
          maxlength="300"
          @input="change('image', { alt: valueOf($event) })"
      /></label>
      <small class="muted wide">{{ $t("richText.altHint") }}</small>
    </template>
    <template v-if="gallery">
      <label
        v-for="(entry, index) in gallery.images"
        :key="entry.imageId"
        class="field"
        >{{ $t("richText.galleryAlt", { number: index + 1 }) }}
        <input
          :value="entry.alt"
          maxlength="300"
          @input="describe(index, valueOf($event))"
      /></label>
      <small class="muted wide">{{ $t("richText.altHint") }}</small>
    </template>
    <label v-if="callout" class="field"
      >{{ $t("richText.tone") }}
      <select
        :value="callout.tone"
        @change="change('callout', { tone: valueOf($event) })"
      >
        <option v-for="tone in richTextTone.options" :key="tone" :value="tone">
          {{ $t("richText.tones." + tone) }}
        </option>
      </select></label
    >
    <div class="actions wide">
      <template v-if="table">
        <q-btn
          v-for="{ key, step } in tableTools"
          :key="key"
          flat
          dense
          no-caps
          :label="$t('richText.tableTools.' + key)"
          @click="run(step)"
        />
      </template>
      <q-btn
        v-if="columns"
        flat
        dense
        no-caps
        :label="$t('richText.deleteColumns')"
        @click="run((chain) => chain.deleteNode('columns'))"
      />
      <q-btn
        v-if="button"
        flat
        dense
        no-caps
        :label="$t('richText.editButton')"
        @click="emit('button', button)"
      />
      <q-btn
        v-if="image || gallery || button"
        flat
        dense
        no-caps
        color="negative"
        :label="$t('richText.deleteElement')"
        @click="removeSelected"
      />
    </div>
  </div>
</template>

<style scoped>
.options {
  align-items: end;
  background: var(--surface-2);
  border-bottom: 1px solid var(--line);
  display: grid;
  gap: var(--space-2) var(--space-3);
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  padding: var(--space-2) var(--space-3);
}
.wide {
  grid-column: 1 / -1;
}
.wide:empty {
  display: none;
}
</style>

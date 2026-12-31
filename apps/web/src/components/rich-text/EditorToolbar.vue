<script setup lang="ts">
import {
  richTextAlign,
  richTextColor,
  type RichTextColor,
} from "@gemeinde/contracts/rich-text";
import {
  matFormatAlignCenter,
  matFormatAlignLeft,
  matFormatAlignRight,
  matFormatBold,
  matFormatClear,
  matFormatColorFill,
  matFormatColorText,
  matFormatItalic,
  matFormatListBulleted,
  matFormatListNumbered,
  matFormatQuote,
  matFormatStrikethrough,
  matFormatUnderlined,
  matGridOn,
  matHorizontalRule,
  matImage,
  matInfo,
  matLink,
  matRedo,
  matSmartButton,
  matUndo,
  matViewColumn,
} from "@quasar/extras/material-icons";
import type { Editor } from "@tiptap/vue-3";
import { QMenu } from "quasar";
import { computed } from "vue";
import { colorClass, highlightClass } from "./elements";
import { insertElement, insertion } from "./insert";

/** The buttons above the text. */
const props = defineProps<{ editor: Editor; images: boolean }>();
const emit = defineEmits<{ image: []; link: []; button: [] }>();
const chain = () => props.editor.chain().focus();

type Tool = {
  /** Message key below `richText`. */
  key: string;
  icon: string;
  run: () => unknown;
  active?: () => boolean;
  disabled?: () => boolean;
};
const markTool = (key: string, icon: string, mark: string): Tool => ({
  key,
  icon,
  run: () => chain().toggleMark(mark).run(),
  active: () => props.editor.isActive(mark),
});
const alignIcons = {
  left: matFormatAlignLeft,
  center: matFormatAlignCenter,
  right: matFormatAlignRight,
};
const paragraph = { type: "paragraph" };
const column = { type: "column", content: [paragraph] };

const history: Tool[] = [
  {
    key: "undo",
    icon: matUndo,
    run: () => chain().undo().run(),
    disabled: () => !props.editor.can().undo(),
  },
  {
    key: "redo",
    icon: matRedo,
    run: () => chain().redo().run(),
    disabled: () => !props.editor.can().redo(),
  },
];
const marks: Tool[] = [
  markTool("bold", matFormatBold, "bold"),
  markTool("italic", matFormatItalic, "italic"),
  markTool("underline", matFormatUnderlined, "underline"),
  markTool("strike", matFormatStrikethrough, "strike"),
  {
    key: "link",
    icon: matLink,
    run: () => emit("link"),
    active: () => props.editor.isActive("link"),
  },
];
const blocks: Tool[] = [
  ...richTextAlign.options.map((align): Tool => ({
    key: "align." + align,
    icon: alignIcons[align],
    run: () => chain().setTextAlign(align).run(),
    active: () => props.editor.isActive({ textAlign: align }),
  })),
  {
    key: "bulletList",
    icon: matFormatListBulleted,
    run: () => chain().toggleBulletList().run(),
    active: () => props.editor.isActive("bulletList"),
  },
  {
    key: "orderedList",
    icon: matFormatListNumbered,
    run: () => chain().toggleOrderedList().run(),
    active: () => props.editor.isActive("orderedList"),
  },
  {
    key: "quote",
    icon: matFormatQuote,
    run: () => chain().toggleBlockquote().run(),
    active: () => props.editor.isActive("blockquote"),
  },
];
const inserts = computed<Tool[]>(() => [
  ...(props.images
    ? [{ key: "image", icon: matImage, run: () => emit("image") }]
    : []),
  {
    key: "callout",
    icon: matInfo,
    run: () => chain().toggleWrap("callout").run(),
    active: () => props.editor.isActive("callout"),
  },
  {
    key: "columns",
    icon: matViewColumn,
    run: () =>
      insertElement(props.editor, {
        type: "columns",
        content: [column, column],
      }),
  },
  {
    key: "table",
    icon: matGridOn,
    run: () =>
      insertion(props.editor)
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
  },
  { key: "button", icon: matSmartButton, run: () => emit("button") },
  {
    key: "rule",
    icon: matHorizontalRule,
    run: () => insertion(props.editor).setHorizontalRule().run(),
  },
]);

const palettes = [
  {
    mark: "textColor",
    key: "textColor",
    icon: matFormatColorText,
    css: colorClass,
  },
  {
    mark: "highlight",
    key: "highlight",
    icon: matFormatColorFill,
    css: highlightClass,
  },
] as const;
function paint(mark: string, color?: RichTextColor) {
  if (color) chain().setMark(mark, { color }).run();
  else chain().unsetMark(mark).run();
}

const headingLevels = [1, 2, 3] as const;
const level = computed({
  get: () =>
    headingLevels.find((value) =>
      props.editor.isActive("heading", { level: value }),
    ) ?? 0,
  set(value) {
    const chosen = headingLevels.find((heading) => heading === value);
    if (chosen) chain().setHeading({ level: chosen }).run();
    else chain().setParagraph().run();
  },
});
</script>

<template>
  <div class="toolbar" role="toolbar" :aria-label="$t('richText.toolbar')">
    <template
      v-for="(group, index) in [
        history,
        'style',
        marks,
        'colors',
        blocks,
        inserts,
      ]"
      :key="index"
    >
      <select
        v-if="group === 'style'"
        v-model="level"
        :aria-label="$t('richText.style')"
      >
        <option :value="0">{{ $t("richText.paragraph") }}</option>
        <option v-for="value in headingLevels" :key="value" :value="value">
          {{ $t("richText.heading", { level: value }) }}
        </option>
      </select>
      <div v-else-if="group === 'colors'" class="group">
        <q-btn
          v-for="palette in palettes"
          :key="palette.mark"
          flat
          dense
          :icon="palette.icon"
          :class="{ active: editor.isActive(palette.mark) }"
          :title="$t('richText.' + palette.key)"
          :aria-label="$t('richText.' + palette.key)"
        >
          <QMenu auto-close no-refocus>
            <div class="palette">
              <button
                v-for="color in richTextColor.options"
                :key="color"
                type="button"
                @click="paint(palette.mark, color)"
              >
                <span :class="palette.css(color)">{{
                  $t("richText.colors." + color)
                }}</span>
              </button>
              <button type="button" @click="paint(palette.mark)">
                {{ $t("richText.colors.none") }}
              </button>
            </div>
          </QMenu>
        </q-btn>
        <q-btn
          flat
          dense
          :icon="matFormatClear"
          :title="$t('richText.clear')"
          :aria-label="$t('richText.clear')"
          @click="chain().unsetAllMarks().clearNodes().run()"
        />
      </div>
      <div v-else-if="typeof group !== 'string'" class="group">
        <q-btn
          v-for="tool in group"
          :key="tool.key"
          flat
          dense
          :icon="tool.icon"
          :class="{ active: tool.active?.() }"
          :aria-pressed="tool.active?.()"
          :disable="tool.disabled?.()"
          :title="$t('richText.' + tool.key)"
          :aria-label="$t('richText.' + tool.key)"
          @click="tool.run()"
        />
      </div>
    </template>
  </div>
</template>

<style scoped>
.toolbar {
  background: var(--surface);
  border-bottom: 1px solid var(--line);
  gap: var(--space-1) var(--space-2);
  justify-content: flex-start;
  padding: var(--space-2);
}
.toolbar select {
  width: auto;
}
.group {
  display: flex;
  flex-wrap: wrap;
}
.active {
  background: var(--primary-soft);
  color: var(--primary-hover);
}
.palette {
  display: grid;
  padding: var(--space-2);
}
.palette button {
  background: none;
  border: 0;
  border-radius: var(--radius-md);
  color: var(--text);
  cursor: pointer;
  padding: var(--space-2) var(--space-3);
  text-align: left;
}
.palette button:hover {
  background: var(--surface-2);
}
</style>

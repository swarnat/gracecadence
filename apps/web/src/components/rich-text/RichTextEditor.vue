<script setup lang="ts">
import type { RichText, RichTextBlock } from "@gemeinde/contracts/rich-text";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/vue-3";
import { ref } from "vue";
import type { Image } from "../../types";
import ImagePicker from "../images/ImagePicker.vue";
import { editorExtensions } from "./editor-extensions";
import EditorToolbar from "./EditorToolbar.vue";
import ElementOptions from "./ElementOptions.vue";
import type { ButtonAttrs } from "./elements";
import { insertElement } from "./insert";
import LinkDialog from "./LinkDialog.vue";
import "./rich-text.css";

/**
 * Writes formatted text. It is large, so load it with `defineAsyncComponent`
 * and only where somebody writes.
 */
const text = defineModel<RichText>({ required: true });
const props = defineProps<{
  label: string;
  /** Offers the images of this group. */
  imageGroupId?: string;
}>();
type Asked =
  { kind: "link"; address: string } | { kind: "button"; attrs?: ButtonAttrs };
const asked = ref<Asked>();
const choosing = ref(false);

const isEmptyLine = (block?: RichTextBlock) =>
  block?.type === "paragraph" && !block.content?.length;
/** The editor keeps an empty line at the end that nobody typed. */
function withoutTrailingLines({ content }: RichText): RichText {
  let end = content.length;
  while (end > 1 && isEmptyLine(content[end - 1])) end--;
  return { type: "doc", content: content.slice(0, end) };
}
const editor = useEditor({
  content: text.value,
  extensions: editorExtensions(),
  editorProps: {
    attributes: {
      class: "rich-text",
      role: "textbox",
      "aria-multiline": "true",
      "aria-label": props.label,
    },
  },
  onUpdate({ editor: changed }) {
    // Only elements of the contract are registered; the server checks again.
    text.value = withoutTrailingLines(changed.getJSON() as RichText);
  },
});

const chain = () => editor.value?.chain().focus();
function insert(element: JSONContent) {
  if (editor.value) insertElement(editor.value, element);
}
function askLink() {
  const { href } = editor.value?.getAttributes("link") ?? {};
  asked.value = { kind: "link", address: typeof href === "string" ? href : "" };
}
function applyLink({ href, label }: ButtonAttrs) {
  const request = asked.value;
  asked.value = undefined;
  if (request?.kind === "button") {
    const attrs = { href, label };
    if (request.attrs) chain()?.updateAttributes("linkButton", attrs).run();
    else insert({ type: "linkButton", attrs });
    return;
  }
  const selected = editor.value?.state.selection;
  if (selected?.empty && !editor.value?.isActive("link"))
    chain()
      ?.insertContent({
        type: "text",
        text: href.replace(/^(?:https?:\/\/|mailto:|tel:)/iu, ""),
        marks: [{ type: "link", attrs: { href } }],
      })
      .run();
  else chain()?.extendMarkRange("link").setLink({ href }).run();
}
function removeLink() {
  asked.value = undefined;
  chain()?.extendMarkRange("link").unsetLink().run();
}
function insertImages(images: readonly Image[]) {
  choosing.value = false;
  const [first, ...others] = images;
  if (!first) return;
  insert(
    others.length
      ? {
          type: "gallery",
          attrs: { images: images.map(({ id }) => ({ imageId: id, alt: "" })) },
        }
      : { type: "image", attrs: { imageId: first.id } },
  );
}
</script>

<template>
  <div class="editor">
    <template v-if="editor">
      <div class="tools">
        <EditorToolbar
          :editor="editor"
          :images="!!imageGroupId"
          @image="choosing = true"
          @link="askLink"
          @button="asked = { kind: 'button' }"
        />
        <ElementOptions
          :editor="editor"
          @button="(attrs) => (asked = { kind: 'button', attrs })"
        />
      </div>
      <EditorContent :editor="editor" class="page" />
    </template>
    <LinkDialog
      v-if="asked"
      :address="asked.kind === 'link' ? asked.address : asked.attrs?.href"
      :label="asked.kind === 'button' ? (asked.attrs?.label ?? '') : undefined"
      :removable="asked.kind === 'link' && !!asked.address"
      @save="applyLink"
      @remove="removeLink"
      @close="asked = undefined"
    />
    <ImagePicker
      v-if="choosing && imageGroupId"
      :group-id="imageGroupId"
      @choose="insertImages"
      @close="choosing = false"
    />
  </div>
</template>

<style scoped>
.editor {
  border: 1px solid var(--line-muted);
  border-radius: var(--radius-md);
}
.editor:focus-within {
  border-color: var(--primary);
}
.tools {
  background: var(--surface);
  border-radius: var(--radius-md) var(--radius-md) 0 0;
  position: sticky;
  top: 0;
  z-index: 1;
}
.page :deep(.ProseMirror) {
  min-height: 14rem;
  outline: none;
  padding: var(--space-4);
}
.page :deep(.ProseMirror-selectednode),
.page :deep(.selectedCell) {
  outline: 2px solid var(--primary);
}

/* On a phone the tools would cover half of the text. */
@media (width <= 600px) {
  .tools {
    position: static;
  }
}

/* The structure stays visible while writing. */
.page :deep(.rt-column) {
  border: 1px dashed var(--line-muted);
  border-radius: var(--radius-sm);
  padding: var(--space-2);
}
</style>

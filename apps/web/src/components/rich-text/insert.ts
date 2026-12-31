import type { ChainedCommands, Editor, JSONContent } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";

/** An image or button that is selected as a whole. */
const selectedElement = ({ state }: Editor) =>
  state.selection instanceof NodeSelection ? state.selection : undefined;

/**
 * Starts a command that adds something. A selected element stays: the new one
 * comes after it. Without this, two images in a row would replace each other.
 */
export function insertion(editor: Editor): ChainedCommands {
  const chain = editor.chain().focus();
  const selected = selectedElement(editor);
  return selected ? chain.setTextSelection(selected.to) : chain;
}
export function insertElement(editor: Editor, element: JSONContent) {
  const selected = selectedElement(editor);
  const chain = editor.chain().focus();
  return selected
    ? chain.insertContentAt(selected.to, element).run()
    : chain.insertContent(element).run();
}

import { maxGalleryImages } from "@gemeinde/contracts/rich-text";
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
export function insertElement(
  editor: Editor,
  element: JSONContent | JSONContent[],
) {
  const selected = selectedElement(editor);
  const chain = editor.chain().focus();
  return selected
    ? chain.insertContentAt(selected.to, element).run()
    : chain.insertContent(element).run();
}

/** A single image stands alone; more become galleries of the allowed size. */
export function imageElements(images: readonly { id: string }[]) {
  const [first, ...others] = images;
  if (first && !others.length)
    return [{ type: "image", attrs: { imageId: first.id } }];
  const galleries: JSONContent[] = [];
  for (let start = 0; start < images.length; start += maxGalleryImages)
    galleries.push({
      type: "gallery",
      attrs: {
        images: images
          .slice(start, start + maxGalleryImages)
          .map(({ id }) => ({ imageId: id, alt: "" })),
      },
    });
  return galleries;
}

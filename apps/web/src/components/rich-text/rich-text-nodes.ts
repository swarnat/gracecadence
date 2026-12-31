import type {
  RichTextBlock,
  RichTextInline,
  RichTextMark,
} from "@gemeinde/contracts/rich-text";
import { h, type VNode } from "vue";
import { imageUrl } from "../../image-url";
import {
  alignClass,
  calloutClass,
  colorClass,
  headingClass,
  headingTag,
  highlightClass,
  imageClass,
  linkAttrs,
} from "./elements";

export type ShownImage = { imageId: string; alt: string };
type Context = {
  /** Shows an image large. */
  open: (image: ShownImage) => void;
  /** Label of the button around an image without a description. */
  openLabel: string;
};
type Content = VNode | string;

const simpleMarks = {
  bold: "strong",
  italic: "em",
  underline: "u",
  strike: "s",
} as const;

function marked(content: Content, mark: RichTextMark): Content {
  switch (mark.type) {
    case "link":
      return h("a", linkAttrs(mark.attrs.href), [content]);
    case "textColor":
      return h("span", { class: colorClass(mark.attrs.color) }, [content]);
    case "highlight":
      return h("mark", { class: highlightClass(mark.attrs.color) }, [content]);
    default:
      return h(simpleMarks[mark.type], [content]);
  }
}

const inlineNode = (item: RichTextInline): Content =>
  item.type === "hardBreak"
    ? h("br")
    : (item.marks ?? []).reduce<Content>(marked, item.text);
/** An empty line keeps its height. */
const lineOf = (content: readonly RichTextInline[] | undefined) =>
  content?.length ? content.map(inlineNode) : [h("br")];

/** A deleted image leaves no broken symbol behind. */
function hideMissing({ target }: Event) {
  const button = target instanceof Element && target.closest("button");
  if (button) button.hidden = true;
}
const imageNode = (
  image: ShownImage,
  size: "small" | "large",
  { open, openLabel }: Context,
) =>
  h(
    "button",
    {
      type: "button",
      class: "rt-zoom",
      "aria-label": image.alt || openLabel,
      onClick: () => open(image),
    },
    [
      h("img", {
        src: imageUrl(image.imageId, size),
        alt: "",
        loading: "lazy",
        onError: hideMissing,
      }),
    ],
  );

type Block<Type extends RichTextBlock["type"]> = Extract<
  RichTextBlock,
  { type: Type }
>;
type Renderers = {
  [Type in RichTextBlock["type"]]: (
    block: Block<Type>,
    context: Context,
  ) => VNode;
};
const list = (
  tag: "ul" | "ol",
  items: Block<"bulletList">["content"],
  context: Context,
  attrs = {},
) =>
  h(
    tag,
    attrs,
    items.map((item) => h("li", richTextNodes(item.content, context))),
  );

/** One entry for each element, so nothing else can ever appear. */
const renderers: Renderers = {
  paragraph: ({ attrs, content }) =>
    h("p", { class: alignClass(attrs?.textAlign) }, lineOf(content)),
  heading: ({ attrs, content }) =>
    h(
      headingTag(attrs.level),
      { class: [headingClass(attrs.level), alignClass(attrs.textAlign)] },
      lineOf(content),
    ),
  horizontalRule: () => h("hr"),
  image: ({ attrs }, context) =>
    h("figure", { class: imageClass(attrs) }, [
      imageNode(attrs, "large", context),
      ...(attrs.caption ? [h("figcaption", attrs.caption)] : []),
    ]),
  gallery: ({ attrs }, context) =>
    h(
      "div",
      { class: "rt-gallery" },
      attrs.images.map((image) => imageNode(image, "small", context)),
    ),
  linkButton: ({ attrs }) =>
    h("p", [
      h("a", { ...linkAttrs(attrs.href), class: "rt-button" }, attrs.label),
    ]),
  bulletList: ({ content }, context) => list("ul", content, context),
  orderedList: ({ attrs, content }, context) =>
    list("ol", content, context, { start: attrs?.start }),
  blockquote: ({ content }, context) =>
    h("blockquote", richTextNodes(content, context)),
  callout: ({ attrs, content }, context) =>
    h("div", { class: calloutClass(attrs.tone) }, [
      ...richTextNodes(content, context),
    ]),
  columns: ({ content }, context) =>
    h(
      "div",
      { class: "rt-columns" },
      content.map((column) =>
        h("div", { class: "rt-column" }, [
          ...richTextNodes(column.content, context),
        ]),
      ),
    ),
  table: ({ content }, context) =>
    h("div", { class: "rt-table" }, [
      h("table", [
        h(
          "tbody",
          content.map((row) =>
            h(
              "tr",
              row.content.map(({ type, attrs, content: cell }) =>
                h(
                  type === "tableHeader" ? "th" : "td",
                  { colspan: attrs?.colspan, rowspan: attrs?.rowspan },
                  richTextNodes(cell, context),
                ),
              ),
            ),
          ),
        ),
      ]),
    ]),
};

/** Formatted text as Vue nodes; no HTML string is ever built. */
export function richTextNodes(
  blocks: readonly RichTextBlock[],
  context: Context,
): VNode[] {
  return blocks.map((block) => {
    // The key picks the renderer of the same type.
    const render = renderers[block.type] as (
      block: RichTextBlock,
      context: Context,
    ) => VNode;
    return render(block, context);
  });
}

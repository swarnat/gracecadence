import { z } from "zod";
import { id } from "./scalars.js";

/**
 * Formatted text as a tree of the elements listed here. Whatever else a client
 * sends is rejected, and no element carries HTML or styles, so a reader can
 * build it from fixed components. Posts use it, further areas can.
 */
const maxPlainText = 50_000;
const maxDepth = 12;
/**
 * Posts from before the editor had up to 10,000 characters. If every other one
 * was a line break, each character became an element.
 */
const maxElements = 12_000;
export const maxGalleryImages = 24;
const shortLine = z.string().trim().max(300);

/** Colours of the design system, readable on every background they meet. */
export const richTextColor = z.enum([
  "blue",
  "purple",
  "teal",
  "orange",
  "pink",
  "green",
  "red",
]);
export const richTextAlign = z.enum(["left", "center", "right"]);
/** The kind of a notice box. */
export const richTextTone = z.enum(["info", "success", "warning", "danger"]);
/** The share of the text width that an image takes on large screens. */
export const richTextImageWidth = z.enum(["small", "medium", "large", "full"]);
/** `left` and `right` let the text flow beside the image. */
export const richTextImagePlace = z.enum(["left", "center", "right"]);

/** No scripts, no data and no addresses within the application's own origin. */
export const richTextLink = z
  .string()
  .trim()
  .max(2000)
  .regex(/^(?:https?:\/\/|mailto:|tel:)\S+$/iu);

const mark = z.discriminatedUnion("type", [
  z.object({ type: z.enum(["bold", "italic", "underline", "strike"]) }),
  z.object({
    type: z.literal("link"),
    attrs: z.object({ href: richTextLink }),
  }),
  z.object({
    type: z.enum(["textColor", "highlight"]),
    attrs: z.object({ color: richTextColor }),
  }),
]);
const inline = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("text"),
    text: z.string().min(1).max(maxPlainText),
    marks: mark.array().max(8).optional(),
  }),
  z.object({ type: z.literal("hardBreak") }),
]);

const line = inline.array().max(maxElements).optional();
const textAlign = richTextAlign.nullish();
const paragraph = z.object({
  type: z.literal("paragraph"),
  attrs: z.object({ textAlign }).optional(),
  content: line,
});
const heading = z.object({
  type: z.literal("heading"),
  attrs: z.object({ level: z.number().int().min(1).max(3), textAlign }),
  content: line,
});
const horizontalRule = z.object({ type: z.literal("horizontalRule") });
/** An image from the image folder of the group. */
const image = z.object({
  type: z.literal("image"),
  attrs: z.object({
    imageId: id,
    /** For people who do not see the image. */
    alt: shortLine,
    /** Shown below the image. */
    caption: shortLine,
    width: richTextImageWidth,
    place: richTextImagePlace,
  }),
});
const gallery = z.object({
  type: z.literal("gallery"),
  attrs: z.object({
    images: z
      .object({ imageId: id, alt: shortLine })
      .array()
      .min(1)
      .max(maxGalleryImages),
  }),
});
/** A link that stands out. */
const linkButton = z.object({
  type: z.literal("linkButton"),
  attrs: z.object({
    label: z.string().trim().min(1).max(80),
    href: richTextLink,
  }),
});

type Leaf =
  | z.infer<typeof paragraph>
  | z.infer<typeof heading>
  | z.infer<typeof horizontalRule>
  | z.infer<typeof image>
  | z.infer<typeof gallery>
  | z.infer<typeof linkButton>;
export type RichTextTone = z.infer<typeof richTextTone>;
type Item = { type: "listItem"; content: RichTextBlock[] };
type Cell = {
  type: "tableCell" | "tableHeader";
  attrs?: { colspan?: number; rowspan?: number };
  content: RichTextBlock[];
};
/** Element that stands on its own, one below the other. */
export type RichTextBlock =
  | Leaf
  | { type: "bulletList"; content: Item[] }
  | { type: "orderedList"; attrs?: { start?: number }; content: Item[] }
  | { type: "blockquote"; content: RichTextBlock[] }
  | {
      type: "callout";
      attrs: { tone: RichTextTone };
      content: RichTextBlock[];
    }
  | {
      type: "columns";
      content: { type: "column"; content: RichTextBlock[] }[];
    }
  | { type: "table"; content: { type: "tableRow"; content: Cell[] }[] };

const block: z.ZodType<RichTextBlock> = z
  .lazy(() =>
    z.discriminatedUnion("type", [
      paragraph,
      heading,
      horizontalRule,
      image,
      gallery,
      linkButton,
      z.object({ type: z.literal("bulletList"), content: listItems }),
      z.object({
        type: z.literal("orderedList"),
        attrs: z
          .object({ start: z.number().int().min(0).max(100_000).optional() })
          .optional(),
        content: listItems,
      }),
      z.object({ type: z.literal("blockquote"), content: blocks }),
      z.object({
        type: z.literal("callout"),
        attrs: z.object({ tone: richTextTone }),
        content: blocks,
      }),
      z.object({
        type: z.literal("columns"),
        content: z
          .object({ type: z.literal("column"), content: blocks })
          .array()
          .min(2)
          .max(3),
      }),
      z.object({
        type: z.literal("table"),
        content: z
          .object({ type: z.literal("tableRow"), content: cells })
          .array()
          .min(1)
          .max(200),
      }),
    ]),
  )
  .meta({ id: "RichTextBlock" });
const blocks = block
  .array()
  .min(1)
  .max(maxElements)
  .meta({ id: "RichTextBlocks" });
const listItems = z
  .object({ type: z.literal("listItem"), content: blocks })
  .array()
  .min(1)
  .max(maxElements)
  .meta({ id: "RichTextItems" });
const span = z.number().int().min(1).max(20).optional();
const cells = z
  .object({
    type: z.enum(["tableCell", "tableHeader"]),
    attrs: z.object({ colspan: span, rowspan: span }).optional(),
    content: blocks,
  })
  .array()
  .max(20);

type Element = {
  type: string;
  text?: string;
  content?: readonly Element[];
};

/** Every element of a text with its depth, in reading order. */
function* elements(
  content: readonly Element[],
  depth = 1,
): Generator<{ element: Element; depth: number }> {
  for (const element of content) {
    yield { element, depth };
    if (element.content) yield* elements(element.content, depth + 1);
  }
}

const separate = new Set(["paragraph", "heading", "hardBreak", "tableRow"]);

type Contents = { content: readonly Element[] };
/** The words without any formatting, one entry for each line of text. */
export function richTextLines(document: Contents) {
  const lines = [""];
  for (const { element } of elements(document.content)) {
    if (separate.has(element.type)) lines.push("");
    lines.push((lines.pop() ?? "") + (element.text ?? ""));
  }
  return lines
    .map((line) => line.replace(/\s+/gu, " ").trim())
    .filter((line) => line);
}
/** The same words in a row, for overviews and mails. */
export const richTextPlain = (document: Contents) =>
  richTextLines(document).join(" ");

/** The ids of all images in a text, each once. */
export function richTextImages(document: RichText) {
  const ids = new Set<string>();
  for (const { element } of elements(document.content)) {
    // The generic walk loses the exact type of the element.
    const found = element as RichTextBlock;
    if (found.type === "image") ids.add(found.attrs.imageId);
    if (found.type === "gallery")
      for (const { imageId } of found.attrs.images) ids.add(imageId);
  }
  return [...ids];
}

/** Whether nested arrays and objects stay within a depth, without recursion. */
function isShallow(value: unknown) {
  // An element adds its object and its list of contents.
  let level: unknown[] = [value];
  for (let depth = 0; depth <= 2 * maxDepth + 6; depth++) {
    level = level.flatMap((entry): unknown[] =>
      entry && typeof entry === "object" ? Object.values(entry) : [],
    );
    if (!level.length) return true;
  }
  return false;
}

const document = z
  .object({ type: z.literal("doc"), content: blocks })
  .superRefine((document, ctx) => {
    let count = 0;
    let length = 0;
    for (const { element, depth } of elements(document.content)) {
      count++;
      length += element.text?.length ?? 0;
      if (depth > maxDepth || count > maxElements || length > maxPlainText) {
        ctx.addIssue({
          code: "custom",
          message: "Der Text ist zu lang oder zu tief verschachtelt.",
        });
        return;
      }
    }
  });
/** Checked for its depth first, because the check of a tree is recursive. */
export const richText = z.preprocess(
  (value) => (isShallow(value) ? value : null),
  document,
);
export type RichText = z.infer<typeof richText>;
export type RichTextColor = z.infer<typeof richTextColor>;
export type RichTextInline = z.infer<typeof inline>;
export type RichTextMark = z.infer<typeof mark>;

/** Plain words as formatted text, each argument a paragraph. */
export const paragraphs = (...lines: string[]): RichText => ({
  type: "doc",
  content: lines.map((text) => ({
    type: "paragraph",
    content: text ? [{ type: "text", text }] : [],
  })),
});

/** Whether a reader would see nothing at all. */
export const isEmptyRichText = (document: RichText) =>
  !richTextPlain(document) &&
  !richTextImages(document).length &&
  ![...elements(document.content)].some(
    ({ element }) => element.type === "linkButton",
  );

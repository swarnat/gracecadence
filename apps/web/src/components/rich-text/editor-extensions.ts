import {
  richTextColor,
  richTextImagePlace,
  richTextImageWidth,
  richTextLink,
  richTextTone,
  type RichTextColor,
  type RichTextTone,
} from "@gemeinde/contracts/rich-text";
import { Mark, Node } from "@tiptap/core";
import { TableKit } from "@tiptap/extension-table";
import { TextAlign } from "@tiptap/extension-text-align";
import { StarterKit } from "@tiptap/starter-kit";
import { imageUrl } from "../../image-url";
import {
  calloutClass,
  colorClass,
  highlightClass,
  imageClass,
  type ButtonAttrs,
  type GalleryAttrs,
  type ImageAttrs,
} from "./elements";

/** Attribute that carries an element through copying and pasting. */
const dataAttribute = "data-rich-text";

/**
 * An element without editable contents. Its attributes travel as JSON; the
 * server checks them like everything else.
 */
const attribute = (name: string, fallback: unknown) => ({
  default: fallback,
  rendered: false,
  parseHTML(element: HTMLElement): unknown {
    try {
      const carried = JSON.parse(
        element.getAttribute(dataAttribute) ?? "{}",
      ) as Record<string, unknown>;
      return carried[name] ?? fallback;
    } catch {
      return fallback;
    }
  },
});
const carry = (attrs: object) => ({ [dataAttribute]: JSON.stringify(attrs) });

/** A value of the list, or the fallback for whatever was pasted. */
const oneOf = <Value extends string>(
  { options }: { options: readonly Value[] },
  value: string | null,
  fallback: Value,
) => options.find((option) => option === value) ?? fallback;

const colored = (
  name: string,
  tag: string,
  css: (color: RichTextColor) => string,
) =>
  Mark.create({
    name,
    addAttributes: () => ({
      color: {
        default: richTextColor.enum.blue,
        parseHTML: (element: HTMLElement) =>
          oneOf(
            richTextColor,
            element.getAttribute("data-color"),
            richTextColor.enum.blue,
          ),
        renderHTML: ({ color }: Record<string, unknown>) => ({
          "data-color": color,
          class: css(color as RichTextColor),
        }),
      },
    }),
    parseHTML: () => [{ tag: `${tag}[data-color]` }],
    renderHTML: ({ HTMLAttributes }) => [tag, HTMLAttributes, 0],
  });

const callout = Node.create({
  name: "callout",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes: () => ({
    tone: {
      default: richTextTone.enum.info,
      parseHTML: (element: HTMLElement) =>
        oneOf(
          richTextTone,
          element.getAttribute("data-tone"),
          richTextTone.enum.info,
        ),
      renderHTML: ({ tone }: Record<string, unknown>) => ({
        "data-tone": tone,
        class: calloutClass(tone as RichTextTone),
      }),
    },
  }),
  parseHTML: () => [{ tag: "div[data-tone]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", HTMLAttributes, 0],
});

const column = Node.create({
  name: "column",
  content: "block+",
  isolating: true,
  parseHTML: () => [{ tag: "div.rt-column" }],
  renderHTML: () => ["div", { class: "rt-column" }, 0],
});
const columns = Node.create({
  name: "columns",
  group: "block",
  content: "column{2,3}",
  parseHTML: () => [{ tag: "div.rt-columns" }],
  renderHTML: () => ["div", { class: "rt-columns" }, 0],
});

const image = Node.create({
  name: "image",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes: () => ({
    imageId: attribute("imageId", ""),
    alt: attribute("alt", ""),
    caption: attribute("caption", ""),
    width: attribute("width", richTextImageWidth.enum.medium),
    place: attribute("place", richTextImagePlace.enum.center),
  }),
  parseHTML: () => [{ tag: `figure[${dataAttribute}]` }],
  renderHTML({ node }) {
    const attrs = node.attrs as ImageAttrs;
    const picture = [
      "img",
      { src: imageUrl(attrs.imageId), alt: attrs.alt, draggable: "false" },
    ];
    const frame = { class: imageClass(attrs), ...carry(attrs) };
    return attrs.caption
      ? ["figure", frame, picture, ["figcaption", attrs.caption]]
      : ["figure", frame, picture];
  },
});

const gallery = Node.create({
  name: "gallery",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes: () => ({ images: attribute("images", []) }),
  parseHTML: () => [{ tag: `div.rt-gallery[${dataAttribute}]` }],
  renderHTML({ node }) {
    const attrs = node.attrs as GalleryAttrs;
    return [
      "div",
      { class: "rt-gallery", ...carry(attrs) },
      ...attrs.images.map(({ imageId, alt }) => [
        "img",
        { src: imageUrl(imageId, "small"), alt, draggable: "false" },
      ]),
    ];
  },
});

const linkButton = Node.create({
  name: "linkButton",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes: () => ({
    label: attribute("label", ""),
    href: attribute("href", ""),
  }),
  parseHTML: () => [{ tag: `p[${dataAttribute}]` }],
  renderHTML({ node }) {
    const attrs = node.attrs as ButtonAttrs;
    return ["p", carry(attrs), ["span", { class: "rt-button" }, attrs.label]];
  },
});

/** Everything the contract `rich-text` allows, and nothing else. */
export const editorExtensions = () => [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    code: false,
    codeBlock: false,
    link: {
      openOnClick: false,
      defaultProtocol: "https",
      isAllowedUri: (url) => richTextLink.safeParse(url).success,
    },
  }),
  TextAlign.configure({
    types: ["heading", "paragraph"],
    alignments: ["left", "center", "right"],
  }),
  TableKit.configure({ table: { resizable: false, renderWrapper: true } }),
  colored("textColor", "span", colorClass),
  colored("highlight", "mark", highlightClass),
  callout,
  column,
  columns,
  image,
  gallery,
  linkButton,
];

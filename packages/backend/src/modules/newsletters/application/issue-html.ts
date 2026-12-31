import type {
  RichTextBlock,
  RichTextColor,
  RichTextInline,
  RichTextMark,
  RichTextTone,
} from "@gemeinde/contracts/rich-text";

/**
 * Turns the text of an issue into the HTML of a mail.
 * Mail programs know neither classes nor most of the modern layout, so every
 * element carries its few styles itself. Only the elements of the contract
 * exist, and every word and address is escaped.
 */
/** Finds the address of an image for people without an account. */
export type ImageUrl = (imageId: string) => string;

const escapes: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/gu, (character) => escapes[character] ?? "");

/** The colours of the design system, as fixed values. */
const colors: Record<RichTextColor, { text: string; highlight: string }> = {
  blue: { text: "#1d4ed8", highlight: "#dbeafe" },
  purple: { text: "#6d28d9", highlight: "#ede9fe" },
  teal: { text: "#0f766e", highlight: "#ccfbf1" },
  orange: { text: "#b45309", highlight: "#ffedd5" },
  pink: { text: "#be185d", highlight: "#fce7f3" },
  green: { text: "#15803d", highlight: "#dcfce7" },
  red: { text: "#b91c1c", highlight: "#fee2e2" },
};
const tones: Record<RichTextTone, RichTextColor> = {
  info: "blue",
  success: "green",
  warning: "orange",
  danger: "red",
};
const buttonColor = "#1d4ed8";
export const line = "#d1d5db";
const imageWidths = { small: 33, medium: 50, large: 75, full: 100 } as const;
const headingSizes = { 1: 24, 2: 20, 3: 17 } as const;

export const tag = (name: string, style: string, content: string, more = "") =>
  `<${name}${style && ` style="${style}"`}${more}>${content}</${name}>`;

function marked(content: string, mark: RichTextMark) {
  switch (mark.type) {
    case "bold":
      return tag("strong", "", content);
    case "italic":
      return tag("em", "", content);
    case "underline":
      return tag("u", "", content);
    case "strike":
      return tag("s", "", content);
    case "link":
      return tag("a", "", content, ` href="${escapeHtml(mark.attrs.href)}"`);
    case "textColor":
      return tag("span", `color:${colors[mark.attrs.color].text}`, content);
    case "highlight":
      return tag(
        "span",
        `background-color:${colors[mark.attrs.color].highlight}`,
        content,
      );
  }
}
const words = (content: readonly RichTextInline[] = []) =>
  content
    .map((part) =>
      part.type === "hardBreak"
        ? "<br>"
        : (part.marks ?? []).reduce(marked, escapeHtml(part.text)),
    )
    .join("");

const aligned = (attrs?: { textAlign?: string | null }) =>
  attrs?.textAlign ? `;text-align:${attrs.textAlign}` : "";

type Block<Type extends RichTextBlock["type"]> = Extract<
  RichTextBlock,
  { type: Type }
>;
type Renderers = {
  [Type in RichTextBlock["type"]]: (
    element: Block<Type>,
    imageUrl: ImageUrl,
  ) => string;
};
const gap = "margin:0 0 16px";

const picture = (address: string, alt: string, width: number) =>
  `<img src="${escapeHtml(address)}" alt="${escapeHtml(alt)}" style="display:block;width:${width}%;height:auto;margin:0 auto">`;
const items = (list: Block<"bulletList">["content"], imageUrl: ImageUrl) =>
  list.map((item) => tag("li", "", issueHtml(item, imageUrl))).join("");
const table = (rows: string) =>
  tag("table", `width:100%;border-collapse:collapse;${gap}`, rows);
const row = (cells: readonly string[]) => tag("tr", "", cells.join(""));

const leaves: Pick<
  Renderers,
  | "paragraph"
  | "heading"
  | "horizontalRule"
  | "image"
  | "gallery"
  | "linkButton"
> = {
  paragraph: ({ attrs, content }) =>
    tag("p", gap + aligned(attrs), words(content) || "&nbsp;"),
  heading({ attrs, content }) {
    const size = headingSizes[attrs.level as keyof typeof headingSizes];
    const style = `margin:24px 0 8px;font-size:${size}px${aligned(attrs)}`;
    return tag(`h${attrs.level}`, style, words(content));
  },
  horizontalRule: () =>
    `<hr style="border:0;border-top:1px solid ${line};margin:24px 0">`,
  image({ attrs: { imageId, alt, caption, width } }, imageUrl) {
    const note = tag(
      "p",
      "margin:4px 0 0;font-size:13px;text-align:center",
      escapeHtml(caption),
    );
    const image = picture(imageUrl(imageId), alt, imageWidths[width]);
    return tag("div", gap, image + (caption ? note : ""));
  },
  gallery: ({ attrs }, imageUrl) =>
    attrs.images
      .map(({ imageId, alt }) =>
        tag("div", gap, picture(imageUrl(imageId), alt, 100)),
      )
      .join(""),
  linkButton({ attrs }) {
    const style = `display:inline-block;padding:10px 18px;border-radius:6px;background-color:${buttonColor};color:#ffffff;text-decoration:none`;
    const href = ` href="${escapeHtml(attrs.href)}"`;
    return tag("p", gap, tag("a", style, escapeHtml(attrs.label), href));
  },
};
const renderers: Renderers = {
  ...leaves,
  bulletList: ({ content }, imageUrl) =>
    tag("ul", gap, items(content, imageUrl)),
  orderedList: ({ attrs, content }, imageUrl) =>
    tag("ol", gap, items(content, imageUrl), ` start="${attrs?.start ?? 1}"`),
  blockquote: (element, imageUrl) =>
    tag(
      "blockquote",
      `${gap};padding:0 0 0 16px;border-left:3px solid ${line}`,
      issueHtml(element, imageUrl),
    ),
  callout(element, imageUrl) {
    const { text, highlight } = colors[tones[element.attrs.tone]];
    const style = `${gap};padding:12px 16px 1px;border-left:4px solid ${text};background-color:${highlight}`;
    return tag("div", style, issueHtml(element, imageUrl));
  },
  columns({ content }, imageUrl) {
    const width = Math.floor(100 / content.length);
    const style = `width:${width}%;padding:0 8px;vertical-align:top`;
    return table(
      row(
        content.map((column) => tag("td", style, issueHtml(column, imageUrl))),
      ),
    );
  },
  table: ({ content }, imageUrl) =>
    table(
      content
        .map(({ content: cells }) =>
          row(cells.map((cell) => tableCell(cell, imageUrl))),
        )
        .join(""),
    ),
};
type Cell = Block<"table">["content"][number]["content"][number];
function tableCell(cell: Cell, imageUrl: ImageUrl) {
  const { colspan = 1, rowspan = 1 } = cell.attrs ?? {};
  return tag(
    cell.type === "tableHeader" ? "th" : "td",
    `padding:8px 8px 0;border:1px solid ${line};text-align:left;vertical-align:top`,
    issueHtml(cell, imageUrl),
    ` colspan="${colspan}" rowspan="${rowspan}"`,
  );
}

export function issueHtml(
  { content }: { content: readonly RichTextBlock[] },
  imageUrl: ImageUrl,
): string {
  return content
    .map((element) => {
      // Every type has its renderer, which TypeScript cannot follow here.
      const render = renderers[element.type] as (
        element: RichTextBlock,
        imageUrl: ImageUrl,
      ) => string;
      return render(element, imageUrl);
    })
    .join("");
}

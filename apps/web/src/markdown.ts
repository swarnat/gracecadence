import MarkdownIt, { type Token } from "markdown-it";
import { h, type VNode } from "vue";

/**
 * Markdown of posts as Vue nodes. No HTML string is ever built: tags in the
 * text stay plain text, and only the elements listed here can appear.
 */
const parser = new MarkdownIt({
  html: false,
  linkify: true,
  // A line break in the text field is a line break for the reader.
  breaks: true,
}).disable(["image", "code", "fence", "table", "lheading"]);
// Scripts, data and relative links have no place in a post.
parser.validateLink = (url) => /^(?:https?:|mailto:|tel:)/iu.test(url);

/** Below the title of the post, which is a second or third level heading. */
const headingTags: Record<string, string> = { h1: "h4", h2: "h4" };
const deepHeading = /^h[3-6]$/u;
const plainTags = new Set([
  "p",
  "ul",
  "ol",
  "li",
  "blockquote",
  "strong",
  "em",
  "s",
]);

type Content = VNode | string;
type Open = { token?: Token; children: Content[] };

function element(token: Token, children: Content[]): Content[] {
  // Paragraphs of a compact list only group their text.
  if (token.hidden) return children;
  const { tag } = token;
  if (tag === "a")
    return [
      h(
        "a",
        {
          href: token.attrGet("href"),
          target: "_blank",
          rel: "noopener noreferrer",
        },
        children,
      ),
    ];
  if (tag === "ol")
    return [h(tag, { start: token.attrGet("start") }, children)];
  if (plainTags.has(tag)) return [h(tag, children)];
  if (deepHeading.test(tag)) return [h("h5", children)];
  return [h(headingTags[tag] ?? "span", children)];
}

function leaf(token: Token): Content[] {
  if (token.type === "inline") return nodes(token.children ?? []);
  if (token.type === "softbreak" || token.type === "hardbreak")
    return [h("br")];
  if (token.type === "hr") return [h("hr")];
  if (token.type === "code_inline") return [h("code", token.content)];
  return [token.content];
}

function nodes(tokens: readonly Token[]): Content[] {
  const root: Open = { children: [] };
  const open = [root];
  for (const token of tokens) {
    const current = open.at(-1) ?? root;
    if (token.nesting > 0) open.push({ token, children: [] });
    else if (token.nesting === 0) current.children.push(...leaf(token));
    else {
      open.pop();
      const parent = open.at(-1) ?? root;
      parent.children.push(
        ...element(current.token ?? token, current.children),
      );
    }
  }
  return root.children;
}

export const markdownNodes = (text: string) => nodes(parser.parse(text, {}));

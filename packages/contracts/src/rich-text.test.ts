import { describe, expect, it } from "vitest";
import {
  isEmptyRichText,
  richText,
  richTextImages,
  richTextPlain,
  type RichText,
} from "./rich-text.js";

const imageId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
const words = (text: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }],
});
const doc = (...content: unknown[]) => ({ type: "doc", content });
const accepts = (...content: unknown[]) =>
  richText.safeParse(doc(...content)).success;
const image = (attrs = {}) => ({
  type: "image",
  attrs: {
    imageId,
    alt: "",
    caption: "",
    width: "medium",
    place: "left",
    ...attrs,
  },
});

describe("formatted text", () => {
  it("keeps the known elements and drops everything else they carry", () => {
    const text = doc(
      {
        type: "heading",
        attrs: { level: 2, textAlign: null, style: "x" },
        content: [
          {
            type: "text",
            text: "Probe",
            marks: [
              { type: "bold" },
              {
                type: "link",
                attrs: {
                  href: "https://example.org",
                  class: "x",
                  onclick: "y",
                },
              },
            ],
          },
        ],
      },
      { type: "callout", attrs: { tone: "info" }, content: [words("Ort")] },
      {
        type: "columns",
        content: [
          { type: "column", content: [words("a")] },
          { type: "column", content: [words("b")] },
        ],
      },
    );
    const parsed = richText.parse(text);
    expect(JSON.stringify(parsed)).not.toMatch(/style|class|onclick/u);
    // Parsing again changes nothing, because each layer checks its input.
    expect(richText.parse(parsed)).toEqual(parsed);
    expect(richTextPlain(parsed)).toBe("Probe Ort a b");
  });

  it("rejects unknown elements, colours and dangerous links", () => {
    const link = (href: string) => ({
      type: "paragraph",
      content: [
        { type: "text", text: "x", marks: [{ type: "link", attrs: { href } }] },
      ],
    });
    expect(accepts(link("https://example.org"), link("mailto:a@b.de"))).toBe(
      true,
    );
    for (const href of [
      "javascript:alert(1)",
      "data:text/html,x",
      "/api/people",
      "https://a b",
    ])
      expect(accepts(link(href))).toBe(false);
    expect(accepts({ type: "iframe", attrs: { src: "https://x" } })).toBe(
      false,
    );
    expect(accepts(image({ width: "120%" }))).toBe(false);
    expect(accepts(image({ imageId: "https://example.org/x.png" }))).toBe(
      false,
    );
    expect(accepts()).toBe(false);
  });

  it("limits the depth, also for texts that would exhaust the check", () => {
    const nested = (depth: number) => {
      let inner: unknown = words("x");
      for (let index = 0; index < depth; index++)
        inner = { type: "blockquote", content: [inner] };
      return inner;
    };
    expect(accepts(nested(5))).toBe(true);
    expect(accepts(nested(12))).toBe(false);
    expect(accepts(nested(50_000))).toBe(false);
  });

  it("limits the length", () => {
    expect(accepts(words("x".repeat(50_000)))).toBe(true);
    expect(accepts(words("x".repeat(30_000)), words("x".repeat(30_000)))).toBe(
      false,
    );
  });

  it("finds each image once and knows an empty text", () => {
    const parse = (...content: unknown[]): RichText =>
      richText.parse(doc(...content));
    const gallery = {
      type: "gallery",
      attrs: {
        images: [
          { imageId, alt: "" },
          { imageId: otherId, alt: "" },
        ],
      },
    };
    const text = parse({ type: "blockquote", content: [image()] }, gallery);
    expect(richTextImages(text)).toEqual([imageId, otherId]);
    expect(isEmptyRichText(text)).toBe(false);
    expect(isEmptyRichText(parse({ type: "paragraph" }, words(" ")))).toBe(
      true,
    );
    const button = {
      type: "linkButton",
      attrs: { label: "Mehr", href: "https://example.org" },
    };
    const callout = {
      type: "callout",
      attrs: { tone: "info" },
      content: [button],
    };
    expect(isEmptyRichText(parse(button))).toBe(false);
    expect(isEmptyRichText(parse(callout))).toBe(false);
  });

  it("accepts the longest former posts line by line", () => {
    const line = [{ type: "text", text: "a" }, { type: "hardBreak" }];
    const content = Array.from({ length: 5000 }, () => line).flat();
    expect(accepts({ type: "paragraph", content })).toBe(true);
    expect(
      accepts({ type: "paragraph", content: [...content, ...content] }),
    ).toBe(false);
  });
});

import type { RichText } from "@gemeinde/contracts/rich-text";
import { describe, expect, it } from "vitest";
import { issueMail } from "./issue-mail.js";

const imageId = "00000000-0000-4000-8000-000000000001";
const text = (words: string, marks?: object[]) => ({
  type: "text",
  text: words,
  marks,
});
const paragraph = (...content: object[]) => ({ type: "paragraph", content });
const mail = (
  content: object[],
  unsubscribeUrl: string | null = "https://x/a?b=1&c",
) =>
  issueMail(
    { subject: "Mai <1>", text: { type: "doc", content } as RichText },
    {
      newsletter: "Gemeinde & Haus",
      unsubscribeUrl,
      imageUrl: (id) => "https://x/bild/" + id,
    },
  );

describe("the mail of an issue", () => {
  it("escapes words, addresses and names", () => {
    const { html } = mail([
      paragraph(
        text(`<script>alert("1")</script>`, [
          { type: "bold" },
          { type: "link", attrs: { href: `https://x/"onclick='1'` } },
        ]),
      ),
    ]);
    expect(html).not.toContain("<script");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("https://x/&quot;onclick=&#39;1&#39;");
    expect(html).toContain("<title>Mai &lt;1&gt;</title>");
    expect(html).toContain("Gemeinde &amp; Haus");
    expect(html).toContain('href="https://x/a?b=1&amp;c"');
  });

  it("knows every element", () => {
    const { html } = mail([
      { type: "heading", attrs: { level: 2, textAlign: "center" } },
      { type: "horizontalRule" },
      {
        type: "image",
        attrs: {
          imageId,
          alt: "Chor",
          caption: "Beim Singen",
          width: "medium",
          place: "center",
        },
      },
      { type: "gallery", attrs: { images: [{ imageId, alt: "Fest" }] } },
      { type: "linkButton", attrs: { label: "Los", href: "https://x/los" } },
      {
        type: "orderedList",
        attrs: { start: 3 },
        content: [{ type: "listItem", content: [paragraph(text("drei"))] }],
      },
      { type: "bulletList", content: [] },
      { type: "blockquote", content: [paragraph(text("Zitat"))] },
      {
        type: "callout",
        attrs: { tone: "warning" },
        content: [paragraph(text("Achtung"))],
      },
      {
        type: "columns",
        content: [
          { type: "column", content: [paragraph(text("links"))] },
          { type: "column", content: [paragraph(text("rechts"))] },
        ],
      },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              {
                type: "tableHeader",
                attrs: { colspan: 2 },
                content: [paragraph(text("Kopf"))],
              },
            ],
          },
        ],
      },
    ]);
    for (const part of [
      "text-align:center",
      "<hr",
      `src="https://x/bild/${imageId}" alt="Chor" style="display:block;width:50%`,
      "Beim Singen",
      'alt="Fest"',
      'href="https://x/los"',
      'start="3"',
      "<blockquote",
      "Achtung",
      "width:50%;padding:0 8px",
      'colspan="2" rowspan="1"',
    ])
      expect(html).toContain(part);
  });

  it("has the same words and links without HTML", () => {
    const { text: plain } = mail([
      paragraph(
        text("Mehr"),
        text(" dazu", [{ type: "link", attrs: { href: "https://x/mehr" } }]),
      ),
      { type: "linkButton", attrs: { label: "Los", href: "https://x/los" } },
    ]);
    expect(plain).toBe(
      [
        "Mehr dazu (https://x/mehr)",
        "Los: https://x/los",
        "-- ",
        "Du bekommst diese E-Mail, weil du „Gemeinde & Haus“ abonniert hast.",
        "Newsletter abbestellen: https://x/a?b=1&c",
      ].join("\n\n"),
    );
  });

  it("marks a test, which nobody can unsubscribe from", () => {
    const test = mail([paragraph(text("Hallo"))], null);
    expect(test.subject).toBe("[Test] Mai <1>");
    expect(test.html).not.toContain("abbestellen");
    expect(test.text).toContain("Das ist ein Test");
  });
});

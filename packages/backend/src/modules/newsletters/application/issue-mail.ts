import type { RichText, RichTextMark } from "@gemeinde/contracts/rich-text";
import {
  escapeHtml,
  issueHtml,
  line,
  tag,
  type ImageUrl,
} from "./issue-html.js";

type Node = {
  type: string;
  text?: string;
  marks?: readonly RichTextMark[];
  attrs?: object;
  content?: readonly Node[];
};
const starts = new Set(["paragraph", "heading", "hardBreak", "tableRow"]);

/** The words with the addresses behind the links, for simple mail programs. */
function issueText({ content }: RichText) {
  const lines: string[] = [""];
  const add = (text: string) => lines.push((lines.pop() ?? "") + text);
  function visit(node: Node) {
    if (starts.has(node.type)) lines.push("");
    if (node.type === "linkButton") {
      const { label, href } = node.attrs as { label: string; href: string };
      lines.push(`${label}: ${href}`, "");
    }
    const link = node.marks?.find((mark) => mark.type === "link");
    if (node.text) add(node.text + (link ? ` (${link.attrs.href})` : ""));
    node.content?.forEach(visit);
  }
  content.forEach(visit);
  return lines
    .map((text) => text.trim())
    .filter((text) => text)
    .join("\n\n");
}

type IssueMail = { subject: string; text: string; html: string };

/** The whole mail, with the reason for getting it and the way out. */
export function issueMail(
  issue: { subject: string; text: RichText },
  {
    newsletter,
    unsubscribeUrl,
    imageUrl,
  }: {
    newsletter: string;
    imageUrl: ImageUrl;
    /** Null for a test, which belongs to no subscription. */
    unsubscribeUrl: string | null;
  },
): IssueMail {
  const reason = unsubscribeUrl
    ? `Du bekommst diese E-Mail, weil du „${newsletter}“ abonniert hast.`
    : `Das ist ein Test von „${newsletter}“. Nur du hast ihn bekommen.`;
  const wayOut = unsubscribeUrl
    ? ` <a href="${escapeHtml(unsubscribeUrl)}">Newsletter abbestellen</a>`
    : "";
  const footer = tag(
    "p",
    `margin:32px 0 0;padding:16px 0 0;border-top:1px solid ${line};font-size:13px;color:#4b5563`,
    escapeHtml(reason) + wayOut,
  );
  const body = tag(
    "div",
    "max-width:640px;margin:0 auto;padding:16px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.5;color:#111827",
    issueHtml(issue.text, imageUrl) + footer,
  );
  return {
    subject: unsubscribeUrl ? issue.subject : `[Test] ${issue.subject}`,
    text: [
      issueText(issue.text),
      "-- ",
      reason,
      ...(unsubscribeUrl ? [`Newsletter abbestellen: ${unsubscribeUrl}`] : []),
    ].join("\n\n"),
    html: `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(issue.subject)}</title></head><body style="margin:0">${body}</body></html>`,
  };
}

// @vitest-environment happy-dom
import { mount } from "@vue/test-utils";
import { describe, expect, it } from "vitest";
import MarkdownText from "./components/posts/MarkdownText.vue";

const render = (text: string) =>
  mount(MarkdownText, { props: { text } }).get("div").element;

describe("MarkdownText", () => {
  it("renders the supported formatting", () => {
    const root = render(
      "## Probe\n\nAm **Freitag** *pünktlich*\num acht.\n\n- Noten\n- Stimmgabel\n\n3. Dritte",
    );
    expect(root.querySelector("h4")?.textContent).toBe("Probe");
    expect(root.querySelector("strong")?.textContent).toBe("Freitag");
    expect(root.querySelector("em")?.textContent).toBe("pünktlich");
    expect(root.querySelectorAll("p br")).toHaveLength(1);
    expect(
      [...root.querySelectorAll("ul > li")].map((item) => item.innerHTML),
    ).toEqual(["Noten", "Stimmgabel"]);
    expect(root.querySelector("ol")?.getAttribute("start")).toBe("3");
  });

  it("shows HTML as text instead of executing it", () => {
    const html =
      '<script>alert(1)</script>\n\n<img src=x onerror="alert(1)"> <b>fett</b>';
    const root = render(html);
    expect(root.querySelectorAll("script, img, b")).toHaveLength(0);
    expect(root.textContent).toContain("<script>alert(1)</script>");
    expect(root.textContent).toContain('<img src=x onerror="alert(1)">');
  });

  it("links only to the web, mail and phone", () => {
    const links = (text: string) =>
      [...render(text).querySelectorAll("a")].map((link) =>
        link.getAttribute("href"),
      );
    expect(
      links(
        "[Seite](https://example.org/a) https://example.org/b [Mail](mailto:a@example.org) [Anruf](tel:+4930123)",
      ),
    ).toEqual([
      "https://example.org/a",
      "https://example.org/b",
      "mailto:a@example.org",
      "tel:+4930123",
    ]);
    for (const target of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "&#106;avascript:alert(1)",
      "java\\script:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:x",
      "//example.org",
      "/api/auth/logout",
    ]) {
      expect(links(`[Klick](${target})`), target).toEqual([]);
      expect(links(`[Klick][ziel]\n\n[ziel]: ${target}`), target).toEqual([]);
    }
    const link = render("https://example.org").querySelector("a");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
  });

  it("loads no images from other servers", () => {
    expect(
      render("![Bild](https://example.org/track.png)").querySelector("img"),
    ).toBeNull();
  });
});

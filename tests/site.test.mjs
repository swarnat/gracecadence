import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const files = readdirSync("site");
const pages = new Map(
  files
    .filter((name) => name.endsWith(".html"))
    .map((name) => [name, readFileSync("site/" + name, "utf8")]),
);
for (const [file, html] of pages) {
  test(file + " links and images resolve", () => {
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    assert.equal(ids.length, new Set(ids).size);
    for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      if (url.startsWith("https://")) continue;
      if (url.startsWith("tel:")) {
        assert.match(url, /^tel:\+[1-9]\d+$/);
        continue;
      }
      const [target, anchor] = url.split("#");
      if (target) assert.ok(readFileSync("site/" + target).length, url);
      if (anchor)
        assert.ok(
          pages.get(target || file)?.includes('id="' + anchor + '"'),
          url,
        );
    }
  });
}
test("every product capture has its own linked tour entry", () => {
  const captures = files.filter(
    (file) => file.endsWith(".webp") && file !== "team.webp",
  );
  const tour = pages.get("tour.html");
  const articles = [
    ...tour.matchAll(
      /<article id="([^"]+)" data-name="[^"]+">([\s\S]*?)<\/article>/g,
    ),
  ];
  assert.ok(articles.length > 0);
  assert.deepEqual(
    articles.map(([, id]) => id + ".webp").sort(),
    captures.sort(),
  );
  for (const [, id, html] of articles)
    assert.ok(html.includes('href="' + id + '.webp"'), id);
});
test("homepage topics lead to the first view of each chapter", () => {
  const topics = [
    ...pages
      .get("index.html")
      .matchAll(
        /<a href="tour.html#([^"]+)">\s*<svg[\s\S]*?<h3>([^<]+)<\/h3>/g,
      ),
  ].map(([, id, title]) => [title, id]);
  const chapters = [
    ...pages
      .get("tour.html")
      .matchAll(
        /<section class="chapter">\s*<h2>([^<]+)<\/h2>\s*<article id="([^"]+)"/g,
      ),
  ].map(([, title, id]) => [title, id]);
  assert.equal(chapters.length, 6);
  assert.deepEqual(topics, chapters);
});

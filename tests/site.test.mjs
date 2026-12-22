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
  assert.ok(captures.length > 0);
  for (const file of captures) {
    const id = file.slice(0, -5);
    assert.ok(
      pages.get("tour.html").includes('<article id="' + id + '">'),
      file,
    );
    assert.ok(
      pages.get("index.html").includes('href="tour.html#' + id + '"'),
      file,
    );
  }
});

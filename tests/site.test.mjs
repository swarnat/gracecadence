import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const html = readFileSync("site/index.html", "utf8");
test("all local links and images resolve", () => {
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(ids.length, new Set(ids).size);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (url.startsWith("https://")) continue;
    if (url.startsWith("tel:")) {
      assert.match(url, /^tel:\+[1-9]\d+$/);
      continue;
    }
    if (url.startsWith("#")) assert.ok(ids.includes(url.slice(1)), url);
    else assert.ok(readFileSync("site/" + url).length, url);
  }
});
test("every product capture has its own tour entry", () => {
  const captures = readdirSync("site").filter(
    (file) => file.endsWith(".webp") && file !== "team.webp",
  );
  assert.ok(captures.length > 0);
  for (const file of captures)
    assert.ok(html.includes('<article id="' + file.slice(0, -5) + '">'), file);
});

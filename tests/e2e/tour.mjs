import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";
const url = new URL("../../site/index.html", import.meta.url).href;
for (const width of [320, 390, 860, 1440]) {
  test("browse the entire tour at " + width + "px", async (t) => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH,
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width, height: 820 } });
    page.setDefaultTimeout(4000);
    await page.goto(url);
    await page.evaluate(() => document.fonts.ready);
    assert.ok(
      await page
        .locator("header nav")
        .evaluate((nav) => nav.clientHeight <= 44),
    );
    const slot = page.getByRole("button", { name: /Mia im Beispiel/ });
    await slot.press("Enter");
    assert.equal(await page.locator(".plan button").innerText(), "MS");
    assert.match(
      await page.getByRole("status").innerText(),
      /Mia hat zugesagt/,
    );
    await page.getByRole("button", { name: /zurücksetzen/ }).click();
    assert.equal(await slot.innerText(), "+");
    await page.locator(".hero .button").click();
    assert.equal(new URL(page.url()).hash, "#mitmachen");
    await page.locator('#funktionen a[href="tour.html"]').click();
    await page.locator("#kalender").waitFor();
    const count = await page.locator("article").count();
    assert.equal(await page.locator(".choices a").count(), count);
    for (let i = 0; i < count; i++) {
      const current = page.locator("article").nth(i);
      await current.waitFor();
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
      assert.equal(await page.locator("article:visible").count(), 1);
      await current.locator(".shot").click();
      await page.locator("dialog img").evaluate((image) => image.decode());
      await page.keyboard.press("Escape");
      await page.locator("dialog").waitFor({ state: "hidden" });
      await page.getByRole("button", { name: "Nächste Ansicht" }).click();
    }
    await page.locator("#kalender").waitFor();
    await page.getByText("Zur Funktionsübersicht").click();
    await page.locator(".stories a").last().click();
    await page.locator("#ablaufplan").waitFor();
    if (width < 900) await page.getByText("Themen und Suche").click();
    await page.locator(".choices a").nth(1).press("Enter");
    await page.locator("#dienstplan").waitFor();
    await page.getByText("Zur Funktionsübersicht").click();
    await page.locator("summary").first().click();
    await page.locator("details:first-child[open] p").waitFor();
    const trial = page.locator("details").filter({ hasText: "ausprobieren?" });
    await trial.locator("p").waitFor();
    assert.match(
      await trial.locator("p").innerText(),
      /kostenlos.*Open Source.*Docker/s,
    );
    await trial.getByRole("link", { name: "Installationsanleitung" }).waitFor();
    assert.equal(
      await page.getByText("Idee oder Fehler melden").getAttribute("href"),
      "https://github.com/swarnat/gracecadence/issues",
    );
    await page.locator("#impressum a[href^='tel:']").waitFor();
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
  });
}
test("open a bookmarked tour entry from the original homepage", async (t) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(url + "#lieder");
  await page.waitForURL("**/tour.html#lieder", { timeout: 4000 });
  await page.locator("#lieder").waitFor();
});

test("follow the family retreat from the public listing to the waiting list", async (t) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(4000);
  await page.goto(url);
  await page.getByRole("link", { name: "Freizeiten", exact: true }).click();
  await page.locator("#freizeiten .example").click();
  await page.locator("#gast").waitFor();
  await page.locator("#gast .shot").click();
  const image = page.locator("dialog img");
  await image.evaluate((el) => el.decode());
  assert.ok(await image.evaluate((el) => el.clientHeight <= innerHeight));
  await page.keyboard.press("Escape");
  await page.getByText("Zur Funktionsübersicht").click();
  await page
    .getByText("Von der Ausschreibung zur Warteliste", { exact: false })
    .click();
  await page.locator("#angebote").waitFor();
  for (const step of ["gast", "anmeldungen", "warteliste"]) {
    await page.getByRole("button", { name: "Nächste Ansicht" }).click();
    await page.locator("#" + step).waitFor();
  }
});
test("search descriptions and navigate between topics on mobile", async (t) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(4000);
  await page.goto(url);
  await page.locator('.topics a[href$="#gruppen"]').click();
  await page.locator("#gruppen").waitFor();
  const menu = page.getByText("Themen und Suche");
  const input = page.getByRole("searchbox");
  await menu.click();
  await input.fill("nichtsgefunden");
  assert.match(await page.getByRole("status").innerText(), /Keine Treffer/);
  await input.fill("KOLLEKTE");
  await page.getByRole("link", { name: "Auswertungen" }).click();
  await page.locator("#auswertungen").waitFor();
  assert.equal(await input.isVisible(), false);
  await menu.click();
  assert.equal(await input.inputValue(), "");
  await input.fill("Newsletter");
  await page.getByRole("link", { name: "Newsletter", exact: true }).click();
  await page.locator("#newsletter").waitFor();
  await page.goBack();
  await page.locator("#auswertungen").waitFor();
  await page.goForward();
  await page.locator("#newsletter").waitFor();
});
test("open a capture from its description without JavaScript", async (t) => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ javaScriptEnabled: false });
  page.setDefaultTimeout(4000);
  await page.goto(url);
  await page.locator('.topics a[href$="#oeffentlich"]').click();
  await page.locator("#foyer .shot").click();
  await page.waitForURL("**/foyer.webp");
});

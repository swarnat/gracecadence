import { expect, signIn, test, url } from "./fixtures";
import { fixtures, get, invite, post, role } from "./support/api";

test("schreibt eine Anleitung, stellt eine frühere Fassung wieder her und zeigt sie dem Team", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const { person, group, member } = fixtures(api);
  const team = await group("Begrüßung Wiki E2E");
  const reader = await person("Willi", "Wiki");
  await member(team.id, reader.id, role(team));

  await page.goto(url() + "/wiki");
  await page.getByRole("button", { name: "Bereich anlegen" }).click();
  const area = page.getByRole("dialog");
  await area.getByLabel("Name", { exact: true }).fill("Begrüßungsdienst");
  await area.getByLabel("Wer liest mit").fill("Begrüßung Wiki");
  await page.getByRole("option", { name: "Begrüßung Wiki E2E" }).click();
  await area.getByRole("button", { name: "Kategorie hinzufügen" }).click();
  await area.getByLabel("Kategorie 1", { exact: true }).fill("Vorher");
  await area.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Begrüßungsdienst" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Seite schreiben" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Titel").fill("Türen öffnen");
  await dialog.getByLabel("Kategorie").selectOption({ label: "Vorher" });
  const text = dialog.getByRole("textbox", { name: "Text" });
  await text.click();
  await page.keyboard.type("Um neun Uhr aufschließen");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const article = page.getByRole("article", { name: "Türen öffnen" });
  await expect(article).toContainText("Um neun Uhr aufschließen");
  await expect(article).toContainText("Vorher");

  // A wrong change is undone from the earlier version.
  await page.getByRole("button", { name: "Bearbeiten" }).click();
  await text.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Um zehn Uhr aufschließen");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(article).toContainText("Um zehn Uhr");
  await page.getByRole("button", { name: "Frühere Fassungen" }).click();
  const versions = page.getByRole("region", { name: "Fassungen" });
  await versions.getByRole("button", { name: "Fassung 2 ansehen" }).click();
  await expect(versions.locator("del")).toHaveText("neun");
  await expect(versions.locator("ins")).toHaveText("zehn");
  await versions.getByRole("button", { name: "Fassung 1 ansehen" }).click();
  await versions
    .getByRole("button", { name: "Diese Fassung wiederherstellen" })
    .click();
  await expect(article).toContainText("Um neun Uhr");
  await expect(versions).toContainText("aus Fassung 1 wiederhergestellt");
  await expect(versions.getByRole("listitem")).toHaveCount(3);

  // The team finds it by searching, on a phone.
  const phone = await browser.newPage({
    viewport: { width: 375, height: 740 },
  });
  await invite(api, phone, reader);
  await signIn(phone, reader.email, "/wiki");
  await phone.getByLabel("Wiki durchsuchen").fill("aufschlie");
  await phone.getByRole("button", { name: "Suchen" }).click();
  await phone.getByRole("link", { name: "Türen öffnen" }).click();
  await expect(
    phone.getByRole("article", { name: "Türen öffnen" }),
  ).toContainText("Um neun Uhr aufschließen");
  await expect(phone.getByRole("button", { name: "Bearbeiten" })).toHaveCount(
    0,
  );
  await phone.close();
});

test("verknüpft einen Dienst mit seiner Anleitung", async ({
  adminPage: page,
  api,
}) => {
  const team = await fixtures(api).group("Technik Wiki E2E");
  const add = (path: string, data: object) => post(api, path, data);
  const area = await add("/api/wiki/areas", {
    name: "Mischpult",
    groupId: team.id,
    categories: [],
  });
  await add("/api/wiki/pages", {
    areaId: area.id,
    title: "Ton einschalten",
    categoryId: null,
    text: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Schalter" }] },
      ],
    },
  });
  await add("/api/service-categories", { name: "Technik Wiki E2E" });

  await page.goto(url() + "/verwaltung/dienste");
  await page.getByLabel("Name", { exact: true }).fill("Ton Wiki E2E");
  await page
    .getByLabel("Dienstkategorie")
    .selectOption({ label: "Technik Wiki E2E" });
  await page
    .getByLabel("Zugehöriges Team")
    .selectOption({ label: "Technik Wiki E2E" });
  await page.getByLabel("Anleitung im Wiki").fill("Ton ein");
  await page
    .getByRole("option", { name: "Ton einschalten (Mischpult)" })
    .click();
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect
    .poll(async () =>
      (
        await get<{ name: string; wikiPageId: string | null }[]>(
          api,
          "/api/services",
        )
      ).some(({ name, wikiPageId }) => name === "Ton Wiki E2E" && !!wikiPageId),
    )
    .toBe(true);
});

test("verwirft die Seiten eines Bereichs auf dem Weg zurück zur Übersicht", async ({
  adminPage: page,
  api,
}) => {
  await post(api, "/api/wiki/areas", {
    name: "Langsamer Bereich",
    groupId: null,
    categories: [],
  });
  // The pages never arrive, so the request ends only by being aborted.
  await page.route("**/api/wiki/pages?*", () => undefined);
  await page.goto(url() + "/wiki");
  const link = page.getByRole("link", { name: /Langsamer Bereich/u });
  const requested = page.waitForRequest(/\/api\/wiki\/pages\?/u);
  await link.click();
  await requested;
  const aborted = page.waitForEvent("requestfailed", (request) =>
    request.url().includes("/api/wiki/pages?"),
  );
  await page.goBack();
  await aborted;
  await expect(link).toBeVisible();
});

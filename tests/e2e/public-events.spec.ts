import { addDays, berlinDay, fromBerlin } from "../../apps/web/src/date";
import { expect, test, url } from "./fixtures";
import { post } from "./support/api";

test("veröffentlicht einen Termin und sagt ihn öffentlich ab", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const { id: campusId } = await post(api, "/api/admin/directory/campuses", {
    name: "Marktort",
  });
  const eventGroup = await post(api, "/api/event-groups", {
    name: "Marktgruppe",
    campusId,
  });
  const venue = await post(api, "/api/venues", {
    name: "Marktkirche",
    campusId,
    room: "Saal",
  });
  const day = addDays(berlinDay(), 4);
  const { id } = await post(api, "/api/events", {
    title: "Probe für den Markt",
    venueId: venue.id,
    startsAt: fromBerlin(day + "T19:00"),
    endsAt: fromBerlin(day + "T20:30"),
    eventGroupId: eventGroup.id,
  });

  // The form waits for the saved settings, which would replace any input.
  let answer: () => void = () => undefined;
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/api/directory", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(url() + "/verwaltung/allgemein");
  await expect(page.getByRole("progressbar").first()).toBeVisible();
  await expect(page.getByLabel("Adresse des Impressums")).toHaveCount(0);
  answer();
  await page
    .getByLabel("Adresse des Impressums")
    .fill("https://gemeinde.example/impressum");
  await page
    .getByLabel("Adresse der Datenschutzerklärung")
    .fill("https://gemeinde.example/datenschutz");
  await page.getByRole("button", { name: "Speichern" }).click();
  await expect(page.getByText("Gespeichert")).toBeVisible();

  await page.goto(url() + "/events/" + id);
  const panel = page.getByRole("region", { name: "Öffentlichkeit" });
  await panel.getByRole("button", { name: "Veröffentlichen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Öffentlicher Titel").fill("Adventsmarkt");
  await dialog
    .getByLabel("Beschreibung für die Öffentlichkeit")
    .fill("Mit Punsch und Musik.");
  const preview = dialog.getByRole("region", { name: "Das wird öffentlich" });
  await expect(preview).toContainText("Adventsmarkt");
  await expect(preview).toContainText("Marktkirche · Saal");
  await expect(preview).not.toContainText("Probe für den Markt");
  await dialog.getByRole("button", { name: "Veröffentlichen" }).click();
  await expect(panel).toContainText("Alle können diesen Termin ohne Konto");

  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  await phone.goto(url() + "/oeffentlich");
  await expect(phone.getByRole("link", { name: "Impressum" })).toHaveAttribute(
    "href",
    "https://gemeinde.example/impressum",
  );
  const areas = phone.getByRole("navigation", { name: "Öffentliche Seiten" });
  await areas.getByRole("link", { name: "Termine" }).click();
  await phone.getByRole("link", { name: "Adventsmarkt" }).click();
  await expect(phone.getByText("Mit Punsch und Musik.")).toBeVisible();
  await expect(phone.getByText("19:00 – 20:30")).toBeVisible();

  await page.getByRole("button", { name: "Bearbeiten" }).click();
  await page.getByRole("button", { name: "Archivieren" }).click();
  await expect(
    page.getByLabel("Bis zum Ende des Tages als abgesagt anzeigen"),
  ).toBeChecked();
  await page.getByRole("button", { name: "Archivieren" }).last().click();
  await expect(page).toHaveURL(/\/kalender/u);

  // A fresh visitor, because answers are cached for a minute.
  const later = await browser.newPage();
  await later.goto(url() + "/oeffentlich/termine");
  await expect(
    later.getByRole("listitem").filter({ hasText: "Adventsmarkt" }),
  ).toContainText("Abgesagt");
  await phone.close();
  await later.close();
});

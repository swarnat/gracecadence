import { addDays, berlinDay, fromBerlin } from "../../apps/web/src/date";
import { requireFixture } from "../fixture";
import { expect, test, url } from "./fixtures";
import { get, post } from "./support/api";

test("trägt eine Besucherzahl über die Liste fehlender Zahlen nach", async ({
  adminPage: page,
  api,
}) => {
  await page.goto(url() + "/verwaltung/kennzahlen");
  await page.getByLabel("Name", { exact: true }).fill("Zuhörende");
  await page.getByRole("button", { name: "Anlegen" }).click();
  await expect(page.getByText("Gespeichert")).toBeVisible();

  await page.getByRole("link", { name: "Zu den Veranstaltungstypen" }).click();
  await page.getByLabel("Typname").fill("Vortragsabend");
  await page.getByRole("button", { name: "Feld hinzufügen" }).first().click();
  await page.getByLabel("Feldname").fill("Wie viele waren da?");
  await page.getByLabel("Feldtyp").selectOption({ label: "Zahl" });
  await expect(page.getByLabel("Vorbelegung")).toBeVisible();
  await page
    .getByRole("combobox", { name: "Kennzahl" })
    .selectOption({ label: "Zuhörende" });
  // Nobody should save a suggested number unchecked.
  await expect(page.getByLabel("Vorbelegung")).toHaveCount(0);
  await page.getByRole("button", { name: "Typ speichern" }).click();
  await expect(page.getByText("Gespeichert")).toBeVisible();

  const { id: campusId } = await post(api, "/api/admin/directory/campuses", {
    name: "Vortragsort",
  });
  const eventGroup = await post(api, "/api/event-groups", {
    name: "Vorträge",
    campusId,
  });
  const venue = await post(api, "/api/venues", {
    name: "Vortragssaal",
    campusId,
    room: "Saal",
  });
  const day = addDays(berlinDay(), -1);
  const event = await post(api, "/api/events", {
    title: "Vortrag über Taizé",
    venueId: venue.id,
    startsAt: fromBerlin(day + "T19:00"),
    endsAt: fromBerlin(day + "T20:00"),
    eventGroupId: eventGroup.id,
  });
  const types = await get<{ id: string; name: string }[]>(
    api,
    "/api/event-types",
  );
  await page.goto(url() + "/events/" + event.id);
  await page
    .getByLabel("Veranstaltungstyp")
    .selectOption(
      requireFixture(types.find(({ name }) => name === "Vortragsabend")).id,
    );
  await page.getByRole("button", { name: "Typ übernehmen" }).click();

  await page.goto(url() + "/auswertungen");
  const missing = page.getByRole("region", { name: "Fehlende Zahlen" });
  await missing
    .getByRole("link", { name: "Eintragen: Vortrag über Taizé" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Wie viele waren da?").fill("1234");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toBeHidden();

  await page.goto(url() + "/auswertungen");
  await expect(missing.getByText("Es fehlen keine Zahlen.")).toBeVisible();
  const events = page.getByRole("region", { name: "Veranstaltungen" });
  await page
    .getByRole("combobox", { name: "Von" })
    .selectOption(day.slice(0, 7));
  const row = events
    .getByRole("table", { name: "Veranstaltungen" })
    .getByRole("row", { name: /^Zuhörende/u });
  await expect(row).toContainText("1.234");
  await expect(row).toContainText("Erfasst für 1 von 1");
});

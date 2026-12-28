import { expect, test, url } from "./fixtures";
import { post } from "./support/api";
import { today } from "../../apps/api/test/support/dates";
import { fromBerlin } from "../../apps/web/src/date";

test("zeigt freie Felder und Teilnehmende eines Veranstaltungstyps in Liste und Detail", async ({
  adminPage: page,
}) => {
  await page.goto(url() + "/verwaltung");
  await page.getByRole("link", { name: "Veranstaltungstypen" }).click();
  await page.getByLabel("Typname").fill("Familienfreizeit");
  const enableEntries = page.getByLabel("Eintragsliste verwenden");
  await expect(enableEntries).not.toBeChecked();
  await expect(
    page.getByLabel("Bezeichnung für die Eintragsliste"),
  ).toHaveCount(0);
  await enableEntries.check();
  await page
    .getByLabel("Bezeichnung für die Eintragsliste")
    .fill("Teilnehmende");
  const eventFields = page.getByRole("group", {
    name: "Zusatzinfos der Veranstaltung",
  });
  const entryFields = page.getByRole("group", { name: "Felder pro Eintrag" });
  for (const [section, label, kind, inList] of [
    [eventFields, "Treffpunkt", "TEXT", true],
    [eventFields, "Interne Planung", "NOTE", false],
    [entryFields, "Anzahl Plätze", "NUMBER", true],
    [entryFields, "Interner Vermerk", "NOTE", false],
  ] as const) {
    await section.getByRole("button", { name: "Feld hinzufügen" }).click();
    const field = section.locator(".field-definition").last();
    await field.getByLabel("Feldname").fill(label);
    await field.getByLabel("Feldtyp").selectOption(kind);
    await field.getByLabel("In der Liste anzeigen").setChecked(inList);
  }
  await eventFields.getByLabel("Vorbelegung").first().fill("Am Bahnhof");
  await page.getByRole("button", { name: "Typ speichern" }).click();
  await expect(page.getByRole("status")).toHaveText("Gespeichert");

  const campus = await post(page.request, "/api/admin/directory/campuses", {
    name: "Campus Freizeit",
  });
  const eventGroup = await post(page.request, "/api/event-groups", {
    name: "Freizeiten",
    campusId: campus.id,
    description: "Freizeiten der Gemeinde",
  });
  const venue = await post(page.request, "/api/venues", {
    name: "Haus am See",
    campusId: campus.id,
    room: "Saal",
  });
  const event = await post(page.request, "/api/events", {
    title: "Familienfreizeit am See",
    eventGroupId: eventGroup.id,
    venueId: venue.id,
    startsAt: fromBerlin(today + "T10:00"),
    endsAt: fromBerlin(today + "T12:00"),
  });
  await page.goto(url() + "/events/" + event.id);
  const extras = page.getByRole("region", { name: "Zusatzinfos" });
  await extras
    .getByLabel("Veranstaltungstyp")
    .selectOption({ label: "Familienfreizeit" });
  await extras.getByRole("button", { name: "Typ übernehmen" }).click();
  await extras.getByRole("button", { name: "Zusatzinfos bearbeiten" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Treffpunkt")).toHaveValue("Am Bahnhof");
  // Clearing it on purpose lasts, although nothing else is filled in.
  await dialog.getByLabel("Treffpunkt").fill("");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(dialog).toBeHidden();
  await extras.getByRole("button", { name: "Zusatzinfos bearbeiten" }).click();
  await expect(dialog.getByLabel("Treffpunkt")).toHaveValue("");
  await dialog.getByLabel("Treffpunkt").fill("Am Haupteingang");
  await dialog.getByLabel("Interne Planung").fill("Ablaufplan intern");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(
    extras.getByText("Ablaufplan intern", { exact: true }),
  ).toBeVisible();
  await expect(dialog).toBeHidden();

  const participants = page.getByRole("region", { name: "Teilnehmende" });
  await participants
    .getByRole("button", { name: "Eintrag hinzufügen" })
    .click();
  await dialog.getByLabel("Name / Titel").fill("Familie Beispiel");
  await dialog.getByLabel("Anzahl Plätze").fill("3");
  await dialog
    .getByLabel("Interner Vermerk")
    .fill("Diese Notiz ist nur im Detail");
  await dialog.getByRole("button", { name: "Speichern", exact: true }).click();
  await expect(
    dialog.getByRole("heading", { name: "Familie Beispiel" }),
  ).toBeVisible();
  await expect(dialog.getByText("Diese Notiz ist nur im Detail")).toBeVisible();
  await dialog.getByRole("button", { name: "Schließen" }).click();
  await expect(
    participants.getByRole("cell", { name: "3", exact: true }),
  ).toBeVisible();
  await expect(
    participants.getByRole("columnheader", { name: "Interner Vermerk" }),
  ).toHaveCount(0);
  await participants.getByRole("button", { name: "Familie Beispiel" }).click();
  await expect(dialog.getByText("Diese Notiz ist nur im Detail")).toBeVisible();
  await dialog.getByRole("button", { name: "Schließen" }).click();

  await page.goto(url() + "/kalender");
  await page.getByRole("button", { name: "Liste", exact: true }).click();
  const listing = page.getByRole("article").filter({
    has: page.getByRole("link", { name: "Familienfreizeit am See" }),
  });
  await expect(listing.getByText("Am Haupteingang")).toBeVisible();
  await expect(listing.getByText("Ablaufplan intern")).toHaveCount(0);
  await page.getByText("Kalenderauswahl", { exact: true }).click();
  await page
    .getByRole("checkbox", { name: "Freizeiten", exact: true })
    .uncheck();
  await expect(listing).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Freizeiten", exact: true }).check();
  await expect(listing).toBeVisible();
  await page.getByRole("link", { name: "Übersicht für Freizeiten" }).click();
  await expect(
    page.getByText("Freizeiten der Gemeinde", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Familienfreizeit am See" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Dienstplan ansehen" }).click();
  await expect(page.getByLabel("Eventgruppe filtern")).toHaveValue(
    eventGroup.id,
  );
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Eventgruppen" })
    .click();
  await page.getByRole("searchbox").fill("Campus Freizeit");
  await page.getByRole("link", { name: "Freizeiten", exact: true }).click();
  await page.getByRole("link", { name: "Im Kalender ansehen" }).click();
  await expect(page.getByLabel("Eventgruppe filtern")).toHaveValue(
    eventGroup.id,
  );

  await page.goto(url() + "/verwaltung/veranstaltungstypen");
  await page
    .getByLabel("Veranstaltungstyp")
    .selectOption({ label: "Familienfreizeit" });
  await enableEntries.uncheck();
  await expect(entryFields).toHaveCount(0);
  await page.getByRole("button", { name: "Typ speichern" }).click();
  await expect(page.getByRole("status")).toHaveText("Gespeichert");
  await page.goto(url() + "/events/" + event.id);
  await expect(extras.getByText("Am Haupteingang")).toBeVisible();
  await expect(participants).toHaveCount(0);
});

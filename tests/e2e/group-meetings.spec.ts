import { dayAfter } from "../../apps/api/test/support/dates";
import { expect, signIn, test, url } from "./fixtures";
import { addDays, fromBerlin } from "../../apps/web/src/date";
import { fixtures, invite, post, role } from "./support/api";
import { dragTileToDay, nextSunday, showWeekOf } from "./support/calendar";

test("plant Gruppentreffen einzeln und als Serie", async ({
  adminPage: page,
  api,
}) => {
  const group = await fixtures(api).group("Hauskreis E2E");
  const users = await fixtures(api).group("Rechte ohne Treffen E2E", "USER");
  await page.goto(url() + "/gruppen");
  const meetings = page.getByRole("region", { name: "Treffen" });
  // User groups only hand out rights and offer no meetings.
  const loaded = page.waitForResponse(`**/api/groups/${users.id}/meetings?*`);
  await page.getByLabel("Gruppe wählen").selectOption(users.id);
  await (await loaded).finished();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(meetings).toHaveCount(0);
  await page.getByLabel("Gruppe wählen").selectOption(group.id);
  await expect(meetings).toContainText("Es sind keine Treffen geplant.");

  // The group name is the usual title of a meeting.
  await meetings.getByRole("button", { name: "Treffen anlegen" }).click();
  const dialog = page.getByRole("dialog").last();
  await expect(dialog.getByLabel("Titel")).toHaveValue("Hauskreis E2E");
  await dialog.getByLabel("Beginn").fill(dayAfter(3) + "T19:00");
  // The end moves along with the start.
  await expect(dialog.getByLabel("Ende", { exact: true })).toHaveValue(
    dayAfter(3) + "T21:00",
  );
  await dialog.getByLabel("Ort").fill("Bei Familie Beispiel");
  await dialog.getByLabel("Wiederholen").check();
  await dialog.getByLabel("Serienende").selectOption("count");
  await dialog.getByLabel("Anzahl Termine").fill("3");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const rows = meetings.getByRole("row", { name: "Hauskreis E2E" });
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("19:00–21:00");
  await expect(rows.first()).toContainText("Bei Familie Beispiel");

  // A change of one meeting leaves the others alone.
  await rows.nth(1).getByRole("button", { name: "bearbeiten" }).click();
  await dialog.getByLabel("Titel").fill("Grillabend");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(rows).toHaveCount(2);
  const barbecue = meetings.getByRole("row", { name: "Grillabend" });
  await expect(barbecue).toContainText("Einzeln geändert");

  await rows.first().getByRole("button", { name: "bearbeiten" }).click();
  await dialog
    .getByLabel("Umfang der Änderung")
    .selectOption("Alle kommenden Treffen der Serie");
  await dialog.getByLabel("Ort").fill("Gemeindehaus");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(rows.nth(1)).toContainText("Gemeindehaus");
  await expect(barbecue).toContainText("Bei Familie Beispiel");

  await barbecue.getByRole("button", { name: "entfernen" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Entfernen", exact: true })
    .click();
  await expect(barbecue).toHaveCount(0);
  await expect(rows).toHaveCount(2);

  await rows.first().getByRole("button", { name: "bearbeiten" }).click();
  await dialog.getByRole("button", { name: "Serie beenden" }).click();
  await page
    .getByRole("dialog")
    .last()
    .getByRole("button", { name: "Serie beenden" })
    .click();
  await expect(meetings).toContainText("Es sind keine Treffen geplant.");
});

test("zeigt Gruppentreffen im Kalender und verschiebt sie dort", async ({
  adminPage: page,
  api,
}) => {
  const group = await fixtures(api).group("Bibelkreis E2E");
  const [day, next] = [nextSunday(), addDays(nextSunday(), -1)];
  await post(api, `/api/groups/${group.id}/meetings`, {
    title: "Bibelabend",
    location: "Gemeindehaus",
    startsAt: fromBerlin(day + "T19:00"),
    endsAt: fromBerlin(day + "T21:00"),
    eventId: null,
  });
  await page.goto(url() + "/kalender");
  await showWeekOf(page, day);
  const tile = (date: string) =>
    page.locator(`[data-date="${date}"]`).getByText("Bibelabend");
  // The administrator does not belong to the group.
  await page.getByText("Kalenderauswahl", { exact: true }).click();
  const others = page.getByLabel("Treffen anderer Gruppen");
  await expect(others).not.toBeChecked();
  await expect(tile(day)).toHaveCount(0);
  await others.check();
  await expect(tile(day)).toBeVisible();
  await expect(page.locator(`[data-date="${day}"]`)).toContainText(
    "Bibelkreis E2E",
  );

  await dragTileToDay(
    page.locator(".calendar-event", { hasText: "Bibelabend" }),
    page,
    next,
  );
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Beginn")).toHaveValue(next + "T19:00");
  await expect(dialog.getByLabel("Ende", { exact: true })).toHaveValue(
    next + "T21:00",
  );
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(tile(next)).toBeVisible();
  await expect(tile(day)).toHaveCount(0);
});

test("zeigt Mitgliedern ohne Rechte die Treffen ihrer Gruppe im Kalender", async ({
  api,
  page,
}) => {
  const { group, person, member } = fixtures(api);
  const circle = await group("Hauskreis Mitglied E2E");
  const reader = await person("Hanna", "Hauskreis");
  await member(circle.id, reader.id, role(circle, circle.roles[0]?.name));
  const day = nextSunday();
  await post(api, `/api/groups/${circle.id}/meetings`, {
    title: "Hauskreisabend",
    location: "",
    startsAt: fromBerlin(day + "T18:00"),
    endsAt: fromBerlin(day + "T20:00"),
    eventId: null,
  });
  await invite(api, page, reader);
  await signIn(page, reader.email, "/meine-dienste");
  await page.getByRole("link", { name: "Kalender", exact: true }).click();
  await showWeekOf(page, day);
  await expect(page.locator(`[data-date="${day}"]`)).toContainText(
    "Hauskreisabend",
  );
  // Without a right there is nothing to open and no other group to offer.
  await expect(
    page.getByRole("button", { name: "Hauskreisabend" }),
  ).toHaveCount(0);
  await page.getByText("Kalenderauswahl", { exact: true }).click();
  await expect(page.getByLabel("Treffen meiner Gruppen")).toBeChecked();
  await expect(page.getByLabel("Treffen anderer Gruppen")).toHaveCount(0);
});

test("plant Treffen im Kalender allein mit dem Recht für Gruppentreffen", async ({
  api,
  page,
}) => {
  const { group, person, member, grant } = fixtures(api);
  await group("Anderer Kreis E2E");
  const [first, other] = ["Planbarer Kreis E2E", "Planbarer Zweitkreis E2E"];
  const circle = await group(first);
  const second = await group(other);
  const users = await group("Treffenplanung E2E", "USER");
  const planner = await person("Paula", "Planung");
  await member(users.id, planner.id, role(users, users.roles[0]?.name));
  for (const { id } of [circle, second])
    await grant(users.id, "meeting.edit", "GROUP", id);
  await invite(api, page, planner);
  await signIn(page, planner.email, "/kalender");
  await page.getByRole("button", { name: "Treffen anlegen" }).click();
  const dialog = page.getByRole("dialog");
  const choice = dialog.getByLabel("Gruppe");
  await expect(choice.locator("option")).toHaveText([first, other]);
  await expect(dialog.getByLabel("Titel")).toHaveValue(first);
  await choice.selectOption(second.id);
  await expect(dialog.getByLabel("Titel")).toHaveValue(other);
  const day = nextSunday();
  await dialog.getByLabel("Titel").fill("Planungsabend");
  await dialog.getByLabel("Beginn").fill(day + "T19:00");
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await expect(dialog).toHaveCount(0);
  await showWeekOf(page, day);
  // The new meeting shows although the planner does not belong to the group.
  const shown = page.locator(`[data-date="${day}"]`);
  await expect(shown).toContainText(other);

  await shown.getByRole("button", { name: "Planungsabend" }).click();
  const remove = { name: "Entfernen", exact: true };
  await dialog.getByRole("button", remove).click();
  await page.getByRole("dialog").last().getByRole("button", remove).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(shown).not.toContainText("Planungsabend");
});

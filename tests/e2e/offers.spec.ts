import { expect, test, url } from "./fixtures";
import { post, type Group } from "./support/api";

/** A promise that the test settles itself. */
function signal() {
  let resolve = () => {};
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

test("richtet die Anmeldung für eine Freizeit ein und ändert sie", async ({
  adminPage: page,
  api,
}) => {
  const name = "Kinderfreizeit E2E";
  const type = await post<Group>(api, "/api/group-types", {
    name: "Freizeit E2E",
    purpose: "OFFER",
    roles: ["Teilnehmer", "Mitarbeit"],
  });
  await post(api, "/api/groups", { name, typeId: type.id, state: "ACTIVE" });

  await page.goto(url() + "/kalender");
  await page
    .getByRole("navigation")
    .getByRole("link", { name: "Angebote" })
    .click();
  const row = page.getByRole("region", { name });
  await expect(row).toContainText("noch nicht eingerichtet");
  await row.getByRole("button", { name: "einrichten" }).click();

  const dialog = page.getByRole("dialog");
  const save = dialog.getByRole("button", { name: "Speichern" });
  // The options of the approval mention places too.
  const places = dialog.getByRole("spinbutton", { name: "Plätze" });
  await dialog.getByLabel("Beginn").fill("2027-07-10");
  await dialog.getByLabel("Ende").fill("2027-07-17");
  await dialog.getByLabel("Anmeldung bis").fill("2027-05-31");
  await places.fill("30");
  await dialog.getByLabel("Mindestalter").fill("8");
  await dialog.getByRole("checkbox", { name: "Teilnehmer" }).uncheck();
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText(
    "mindestens eine Rolle",
  );
  await dialog.getByRole("checkbox", { name: "Teilnehmer" }).check();
  await save.click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText("Plätze: 30");
  await expect(row).toContainText("31.05.2027");

  await row.getByRole("button", { name: "bearbeiten" }).click();
  await expect(
    dialog.getByRole("checkbox", { name: "Teilnehmer" }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("checkbox", { name: "Mitarbeit" }),
  ).not.toBeChecked();
  await places.fill("25");
  await dialog.getByLabel("Mindestalter").fill("");
  await save.click();
  await expect(row).toContainText("Plätze: 25");
  await page.reload();
  await expect(row).toContainText("Plätze: 25");
});

test("legt ein Angebot samt Gruppe in einem Formular an", async ({
  adminPage: page,
  api,
}) => {
  const name = "Jugendfreizeit E2E";
  // With a second type the dialog offers a choice.
  await post(api, "/api/group-types", {
    name: "Kurs E2E",
    purpose: "OFFER",
    roles: ["Kursleitung"],
  });
  await page.goto(url() + "/angebote");
  await page.getByRole("button", { name: "Angebot anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  const type = dialog.getByLabel("Gruppentyp");
  await type.selectOption({ label: "Kurs E2E" });
  await expect(
    dialog.getByRole("checkbox", { name: "Kursleitung" }),
  ).not.toBeChecked();
  await type.selectOption({ label: "Freizeit" });
  await expect(
    dialog.getByRole("checkbox", { name: "Teilnehmer" }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("checkbox", { name: "Mitarbeit" }),
  ).not.toBeChecked();
  await dialog.getByLabel("Beginn").fill("2027-08-01");
  await dialog.getByLabel("Ende").fill("2027-08-08");
  await dialog.getByLabel("Anmeldung bis").fill("2027-06-30");

  // The group stays when only its registration fails; saving again finishes it.
  await page.route("**/api/offers", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  const save = dialog.getByRole("button", { name: "Speichern" });
  await save.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(dialog.getByRole("heading", { name })).toBeVisible();
  await page.unroute("**/api/offers");
  await expect(dialog.getByLabel("Beginn")).toHaveValue("2027-08-01");
  await save.click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("region", { name });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText("Plätze: 20");
});

test("zeigt das neue Angebot auch bei einer verspäteten älteren Liste", async ({
  adminPage: page,
}) => {
  const name = "Winterfreizeit E2E";
  await page.goto(url() + "/angebote");
  await page.getByRole("button", { name: "Angebot anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByRole("checkbox", { name: "Teilnehmer" }).check();
  await dialog.getByLabel("Beginn").fill("2027-12-27");
  await dialog.getByLabel("Ende").fill("2027-12-30");
  await dialog.getByLabel("Anmeldung bis").fill("2027-11-30");

  // The first reload reads the list before the offer exists and answers last.
  const staleRead = signal();
  const release = signal();
  const staleAnswered = signal();
  let reloads = 0;
  await page.route("**/api/offers", async (route) => {
    if (route.request().method() === "POST") {
      await staleRead.promise;
      return route.continue();
    }
    reloads += 1;
    if (reloads > 1) return route.continue();
    const response = await route.fetch();
    staleRead.resolve();
    await release.promise;
    // The page may have aborted the superseded request.
    await route.fulfill({ response }).catch(() => undefined);
    staleAnswered.resolve();
  });
  await dialog.getByRole("button", { name: "Speichern" }).click();
  const row = page.getByRole("region", { name });
  await expect(row).toContainText("Plätze: 20");
  release.resolve();
  await staleAnswered.promise;
  // Another round trip gives the page time to handle the late answer.
  await page.evaluate(() => fetch("/health").then((answer) => answer.text()));
  await expect(row).toContainText("Plätze: 20");
});

test("lässt sich während des Speicherns nicht schließen", async ({
  adminPage: page,
}) => {
  await page.goto(url() + "/angebote");
  await page.getByRole("button", { name: "Angebot anlegen" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill("Herbstfreizeit E2E");
  await dialog.getByRole("checkbox", { name: "Teilnehmer" }).check();
  await dialog.getByLabel("Beginn").fill("2027-10-10");
  await dialog.getByLabel("Ende").fill("2027-10-15");
  await dialog.getByLabel("Anmeldung bis").fill("2027-09-15");

  const requested = signal();
  const release = signal();
  await page.route("**/api/groups", async (route) => {
    requested.resolve();
    await release.promise;
    await route.continue();
  });
  await dialog.getByRole("button", { name: "Speichern" }).click();
  await requested.promise;
  await expect(
    dialog.getByRole("button", { name: "Abbrechen" }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  release.resolve();
  await expect(dialog).toBeHidden();
});

import { expect, test, url } from "./fixtures";
import { post, type Group } from "./support/api";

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

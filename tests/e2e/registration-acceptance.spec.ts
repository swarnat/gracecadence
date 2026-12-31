import type { APIRequestContext, Browser, Page } from "@playwright/test";
import { mailsTo, mailText } from "../../apps/api/test/mailbox";
import { expect, mail, signIn, test, url } from "./fixtures";
import {
  emailLink,
  fixtures,
  invite,
  offerFixture,
  post,
  role,
} from "./support/api";

// The scenarios of the acceptance of M5 in docs/ROADMAP.md. That siblings wait
// together for one free place is part of registrations.spec.ts.

/** The page of the offer as the office sees it. */
function officeView(page: Page) {
  const panel = page.getByRole("region", { name: "Anmeldungen", exact: true });
  return {
    open: (groupId: string) => page.goto(url() + "/angebote/" + groupId),
    places: page.getByRole("region", { name: "Übersicht" }),
    panel,
    confirmed: panel.getByRole("region", { name: "Bestätigt" }),
    waiting: panel.getByRole("region", { name: "Warteliste" }),
  };
}

/** A parent with one child, signed in on the page for registrations. */
async function family(
  api: APIRequestContext,
  browser: Browser,
  names: { parent: string; child: string; label: string },
) {
  const { person, group, member, grant } = fixtures(api);
  const { label } = names;
  const parent = await person(names.parent, label);
  const child = await person(names.child, label);
  await post(api, `/api/people/${child.id}/relationships`, {
    kind: "PARENT",
    targetId: parent.id,
  });
  const users = await group("Familie " + label, "USER");
  await member(users.id, parent.id, role(users, users.roles[0]?.name));
  await grant(users.id, "registration.apply");
  const context = await browser.newContext();
  const page = await context.newPage();
  await invite(api, page, parent);
  await signIn(page, parent.email, "/anmeldungen");
  return { parent, page, close: () => context.close() };
}

async function registerChild(page: Page, offer: string, child: string) {
  await page.getByRole("button", { name: `Für ${offer} anmelden` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox", { name: child }).check();
  await dialog.getByRole("button", { name: "Verbindlich anmelden" }).click();
  await expect(dialog).toBeHidden();
}

test("Abnahme M5: nach einer Absage rückt ein Kind nach und die Eltern bekommen eine Mail", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const name = "Volle Freizeit E2E";
  const subject = "Anmeldung bestätigt: " + name;
  const { id } = await offerFixture(api, "Volle Freizeiten E2E", name);
  const first = await family(api, browser, {
    parent: "Albert",
    child: "Anton",
    label: "Erstfamilie",
  });
  const second = await family(api, browser, {
    parent: "Beate",
    child: "Berta",
    label: "Zweitfamilie",
  });
  const office = officeView(page);

  await registerChild(first.page, name, "Anton");
  const firstOffer = first.page.getByRole("region", { name });
  await expect(firstOffer).toContainText(/Anton Erstfamilie\s*Bestätigt/);
  await second.page.reload();
  const secondOffer = second.page.getByRole("region", { name });
  await expect(secondOffer).toContainText("Keine freien Plätze");
  await registerChild(second.page, name, "Berta");
  await expect(secondOffer).toContainText(/Berta Zweitfamilie\s*Warteliste/);
  await office.open(id);
  await expect(office.places).toContainText("1 von 1");
  await expect(office.confirmed).toContainText("Anton Erstfamilie");
  await expect(office.waiting).toContainText("Berta Zweitfamilie");

  await firstOffer
    .getByRole("button", { name: `Anmeldung von Anton für ${name}` })
    .click();
  await first.page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Zurückziehen" })
    .click();
  await expect(firstOffer.getByRole("listitem")).toHaveCount(0);

  const text = await mailText(mail(), second.parent.email, subject);
  expect(text).toContain("Berta");
  expect(text).toContain(url() + "/anmeldungen");
  await second.page.reload();
  await expect(secondOffer).toContainText(/Berta Zweitfamilie\s*Bestätigt/);
  await page.reload();
  await expect(office.places).toContainText("1 von 1");
  await expect(office.confirmed).toContainText("Berta Zweitfamilie");
  await expect(office.confirmed).not.toContainText("Anton");
  await expect(office.waiting).toBeHidden();
  const subjects = async (email: string) =>
    (await mailsTo(mail(), email)).filter(({ Subject }) => Subject === subject);
  expect(await subjects(second.parent.email)).toHaveLength(1);
  expect(await subjects(first.parent.email)).toHaveLength(0);
  await first.close();
  await second.close();
});

test("Abnahme M5: ohne Konto belegt erst die bestätigte Anmeldung einen Platz", async ({
  adminPage: page,
  api,
  browser,
}) => {
  const name = "Gästefreizeit E2E";
  const { id, offerId } = await offerFixture(api, "Gästefreizeiten E2E", name);
  const published = await api.patch(
    url() + `/api/offers/${offerId}/publication`,
    { data: { published: true } },
  );
  await expect(published).toBeOK();
  const office = officeView(page);

  /** Fills in the public form and stops before the link in the mail. */
  async function request(firstName: string) {
    const context = await browser.newContext();
    const guest = await context.newPage();
    const email = firstName.toLowerCase() + ".gast@example.test";
    await guest.goto(url() + "/oeffentlich/angebote");
    await guest.getByRole("link", { name }).click();
    const free = guest.getByRole("region", { name: "Übersicht" });
    await expect(free).toContainText(/Freie Plätze\s*1/);
    await guest.getByRole("button", { name: "Ohne Konto anmelden" }).click();
    const form = guest.getByRole("form", { name: "Anmeldung ohne Konto" });
    await form.getByLabel("Vorname").fill(firstName);
    await form.getByLabel("Nachname").fill("Gast");
    await form.getByLabel("E-Mail").fill(email);
    await form
      .getByRole("button", { name: "Bestätigungslink anfordern" })
      .click();
    await expect(guest.getByRole("status")).toContainText(email);
    return {
      page: guest,
      email,
      state: guest.getByRole("listitem"),
      confirm: async () => {
        await guest.goto(
          await emailLink(email, "Anmeldung bestätigen: " + name),
        );
        await guest
          .getByRole("button", { name: "Verbindlich anmelden" })
          .click();
      },
      close: () => context.close(),
    };
  }

  const early = await request("Gudrun");
  // The second guest still sees the free place, and the office no registration.
  const late = await request("Holger");
  await office.open(id);
  await expect(office.places).toContainText("0 von 1");
  await expect(office.panel).toContainText("Es gibt noch keine Anmeldungen");

  // Not the request counts, but who confirms first.
  await late.confirm();
  await expect(late.state).toContainText("Bestätigt");
  await early.confirm();
  await expect(early.state).toContainText("Warteliste");
  await page.reload();
  await expect(office.places).toContainText("1 von 1");
  await expect(office.confirmed).toContainText("Holger Gast");
  await expect(office.waiting).toContainText("Gudrun Gast");

  await late.page.getByRole("button", { name: "Anmeldung von Holger" }).click();
  await late.page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Zurückziehen" })
    .click();
  await expect(late.state).toContainText("Abgemeldet");
  await early.page.goto(
    await emailLink(early.email, "Anmeldung bestätigt: " + name),
  );
  await early.page.reload();
  await expect(early.state).toContainText("Bestätigt");
  await early.close();
  await late.close();
});

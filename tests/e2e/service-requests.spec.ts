import { expect, test, url, mail, signIn } from "./fixtures";
import {
  post,
  get,
  fixtures,
  role,
  emailLink,
  invite,
  type ID,
  type Person,
  type Position,
} from "./support/api";
import { today } from "../../apps/api/test/support/dates";
import { dragTileToDay, showWeekOf } from "./support/calendar";
import { addDays, dayIndex } from "../../apps/web/src/date";
import { mailText, matchingMail } from "../../apps/api/test/mailbox";
import { requireFixture } from "../fixture";
import { choose } from "./support/select";

test("plant Dienstbedarf, nimmt Antworten ohne Anmeldung an, fragt Ersatz an und zeigt aktuelle Einsatzdetails", async ({
  adminPage: page,
  browser,
}) => {
  await page.goto(url() + "/kalender");
  const office = page.request;
  const { group, member, grant, person } = fixtures(office);
  const campus = await post(office, "/api/admin/directory/campuses", {
    name: "M2 Campus",
  });
  const sunday = await post(office, "/api/event-groups", {
    name: "Sonntagsgottesdienste M2",
    campusId: campus.id,
  });
  const youth = await post(office, "/api/event-groups", {
    name: "Jugendgottesdienste M2",
    campusId: campus.id,
  });
  const hall = await post(office, "/api/venues", {
    name: "Saal",
    campusId: campus.id,
    room: "Großer Raum",
  });
  const house = await post(office, "/api/venues", {
    name: "Gemeindehaus",
    campusId: campus.id,
    address: "Kirchweg 1",
  });
  const team = await group("Welcome M2", "TEAM", {
    campusId: campus.id,
  });
  const category = await post(office, "/api/service-categories", {
    name: "Welcome M2",
  });
  const service = await post(office, "/api/services", {
    name: "Begrüßung",
    categoryId: category.id,
    teamId: team.id,
  });
  const people = await Promise.all(
    ["Anna", "Ben", "Cara"].map((name) => person(name, "Welcome")),
  );
  for (const person of people) await member(team.id, person.id, role(team));
  const teamBefore = await get(office, "/api/groups/" + team.id + "/members");
  const roleCarrier = await group("Sonntagsleitung M2", "USER");
  const leader = await person("Alex", "Sonntagsleitung");
  await member(roleCarrier.id, leader.id, role(roleCarrier));
  await grant(roleCarrier.id, "event.read", "EVENT_GROUP", sunday.id);
  await grant(roleCarrier.id, "event.read", "EVENT_GROUP", youth.id);
  await grant(roleCarrier.id, "event.edit", "EVENT_GROUP", sunday.id);
  await grant(roleCarrier.id, "service.assign", "EVENT_GROUP", sunday.id);
  await page.reload();
  await page.getByRole("button", { name: "Event anlegen" }).click();
  const eventDialog = page.getByRole("dialog");
  const eventDay = addDays(today, 1);
  await eventDialog.getByLabel("Titel").fill("Sonntagsgottesdienst M2");
  await eventDialog.getByLabel("Eventgruppe").selectOption(sunday.id);
  await eventDialog.getByLabel("Beginn").fill(eventDay + "T10:00");
  await eventDialog.getByLabel("Ende").fill(eventDay + "T10:45");
  await eventDialog.getByLabel("Ort", { exact: true }).selectOption(hall.id);
  await eventDialog.getByRole("button", { name: "Speichern" }).click();
  await expect(
    page.getByRole("heading", { name: "Sonntagsgottesdienst M2" }),
  ).toBeVisible();
  const createdUrl = page.url();
  const eventId = requireFixture(
    new URL(createdUrl).pathname.split("/").at(-1),
  );
  await page.goto(url() + "/kalender");
  await expect(page.locator(".calendar-grid")).toBeVisible();
  await showWeekOf(page, eventDay);
  const originalDay = page.locator('[data-date="' + eventDay + '"]');
  const destinationDay = addDays(eventDay, dayIndex(eventDay) === 0 ? 1 : -1);
  const destination = page.locator('[data-date="' + destinationDay + '"]');
  const tile = page
    .locator(".calendar-event")
    .filter({ hasText: "Sonntagsgottesdienst M2" });
  await expect(originalDay.locator(tile)).toHaveCSS("--event-color", "#17663e");
  await dragTileToDay(originalDay.locator(tile), page, destinationDay);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Speichern", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Änderung bestätigen", exact: true })
    .click();
  await expect(destination.locator(tile)).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await dragTileToDay(destination.locator(tile), page, eventDay);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Speichern", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Änderung bestätigen", exact: true })
    .click();
  await expect(originalDay.locator(tile)).toBeVisible();
  await page.goto(createdUrl);
  await expect(
    page.getByRole("heading", { name: "Sonntagsgottesdienst M2" }),
  ).toBeVisible();
  const event = await get<{
    appointment: { startsAt: string; endsAt: string };
  }>(office, "/api/events/" + eventId);
  const youthEvent = await post(office, "/api/events", {
    ...event.appointment,
    title: "Jugendgottesdienst M2",
    venueId: hall.id,
    eventGroupId: youth.id,
  });
  await page.getByRole("link", { name: "Verwaltung", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Einstellungsbereiche" })
    .getByRole("link", { name: /^Eventgruppen/ })
    .click();
  const eventGroups = page.getByRole("region", { name: "Eventgruppen" });
  await eventGroups
    .locator(".toolbar")
    .filter({ hasText: "Sonntagsgottesdienste M2" })
    .getByRole("button", { name: "Bearbeiten" })
    .click();
  await eventGroups.getByLabel("Kalenderfarbe").selectOption("PURPLE");
  await eventGroups
    .getByRole("button", { name: "Speichern", exact: true })
    .click();
  await expect(
    eventGroups.getByRole("button", { name: "Anlegen", exact: true }),
  ).toBeVisible();
  await page.goto(createdUrl);
  const leaderPage = await browser.newPage();
  try {
    await invite(office, leaderPage, leader);
    await signIn(leaderPage, leader.email, "/events/" + eventId);
    await leaderPage.getByLabel("Dienst").selectOption(service.id);
    await leaderPage.getByLabel("Positionen", { exact: true }).fill("2");
    await leaderPage.getByRole("button", { name: "Speichern" }).click();
    await expect(leaderPage.locator(".position-card.open")).toHaveCount(2);
    const scopedDenied = await leaderPage.request.patch(
      url() + "/api/events/" + youthEvent.id + "/demand",
      { data: { serviceId: service.id, count: 2 } },
    );
    expect(scopedDenied.status()).toBe(403);
    await leaderPage.goto(url() + "/kalender");
    await expect(leaderPage.locator(".calendar-grid")).toBeVisible();
    const youthTile = leaderPage
      .locator(".calendar-event")
      .filter({ hasText: "Jugendgottesdienst M2" });
    const sundayTile = leaderPage
      .locator(".calendar-event")
      .filter({ hasText: "Sonntagsgottesdienst M2" });
    await showWeekOf(leaderPage, eventDay);
    await expect(youthTile).toHaveAttribute("draggable", "false");
    await expect(youthTile).toHaveCSS("--event-color", "#2346c8");
    await expect(sundayTile).toHaveCSS("--event-color", "#5b3fc4");
    await leaderPage
      .getByRole("button", { name: "Monat", exact: true })
      .click();
    await expect(youthTile).toBeVisible();
    await expect(sundayTile).toHaveCSS("--event-color", "#5b3fc4");
    await leaderPage.getByLabel("Eventgruppe filtern").selectOption(youth.id);
    await expect(
      leaderPage.getByRole("link", { name: "Sonntagsgottesdienst M2" }),
    ).toHaveCount(0);
    await expect(youthTile).toBeVisible();
    await leaderPage.goto(createdUrl);
    const positions = leaderPage.locator(".position-card");
    async function request(
      position: number,
      person: Person,
      replacement = false,
    ) {
      await positions
        .nth(position)
        .getByRole("button", {
          name: replacement ? "Ersatz anfragen" : "Person anfragen",
        })
        .click();
      const dialog = leaderPage.getByRole("dialog");
      await choose(
        dialog.getByLabel("Person aus dem Team"),
        `${person.firstName} ${person.lastName}`,
      );
      await dialog.getByRole("button", { name: "Person anfragen" }).click();
      await expect(
        positions.nth(position).getByText("Angefragt", { exact: true }),
      ).toBeVisible();
    }
    await request(0, requireFixture(people[0]));
    await request(1, requireFixture(people[1]));

    const volunteer = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    try {
      const first = await emailLink(
        requireFixture(people[0]).email,
        "Dienstanfrage: Begrüßung",
      );
      const second = await emailLink(
        requireFixture(people[1]).email,
        "Dienstanfrage: Begrüßung",
      );
      await volunteer.goto(first);
      await volunteer.getByRole("button", { name: "Zusagen" }).click();
      await expect(
        volunteer.getByText("Rückmeldung gespeichert"),
      ).toBeVisible();
      await volunteer.goto(second);
      const decline = volunteer.getByRole("button", { name: "Absagen" });
      const question = volunteer.getByRole("alertdialog");
      await decline.click();
      await question.getByRole("button", { name: "Zurück" }).click();
      await expect(question).toBeHidden();
      await decline.click();
      await question.getByRole("button", { name: "Absagen" }).click();
      await expect(
        volunteer.getByText("Rückmeldung gespeichert"),
      ).toBeVisible();
      await leaderPage.reload();
      await expect(leaderPage.locator(".position-card.open")).toHaveCount(1);
      await expect(leaderPage.getByText("1 von 2 zugesagt")).toBeVisible();
      await leaderPage
        .getByRole("link", { name: "Dienstplan", exact: true })
        .click();
      await expect(leaderPage.getByText("1 offen")).toBeVisible();
      await expect(
        leaderPage.getByRole("columnheader", { name: "Begrüßung" }),
      ).toBeVisible();
      await leaderPage.goto(createdUrl);
      await request(1, requireFixture(people[2]), true);
      await expect(leaderPage.getByText("1 von 2 zugesagt")).toBeVisible();
      await emailLink(
        requireFixture(people[2]).email,
        "Dienstanfrage: Begrüßung",
      );
      const pending = await get<{ positions: { attempts: ID[] }[] }>(
        office,
        "/api/events/" + eventId,
      );
      const pendingId = requireFixture(
        requireFixture(pending.positions[1]).attempts.at(-1),
      ).id;
      expect(
        (
          await leaderPage.request.post(
            url() + "/api/my-services/" + pendingId + "/answer",
            { data: { answer: "ACCEPTED" } },
          )
        ).status(),
      ).toBe(403);
      const responders = await group("Rückmeldungen M2", "USER");
      await member(
        responders.id,
        requireFixture(people[2]).id,
        role(responders),
      );
      await grant(responders.id, "service.respond", "EVENT_GROUP", sunday.id);
      await invite(office, volunteer, requireFixture(people[2]));
      await signIn(
        volunteer,
        requireFixture(people[2]).email,
        "/meine-dienste",
      );
      await expect
        .poll(() =>
          volunteer.evaluate(
            () => document.documentElement.scrollWidth <= window.innerWidth,
          ),
        )
        .toBe(true);
      await volunteer.getByRole("button", { name: "Zusagen" }).click();
      await expect(
        volunteer.getByText("Rückmeldung gespeichert"),
      ).toBeVisible();
      await leaderPage.reload();
      await expect(leaderPage.getByText("Besetzung vollständig")).toBeVisible();
      await positions.nth(1).getByText("Verlauf").click();
      await expect(positions.nth(1).locator("li")).toHaveText([
        /Ben Welcome · Angefragt/,
        /Ben Welcome · Abgesagt/,
        /Cara Welcome · Angefragt/,
        /Cara Welcome · Zugesagt/,
      ]);
      expect(await get(office, "/api/groups/" + team.id + "/members")).toEqual(
        teamBefore,
      );
      const detail = await get<{ positions: Position[] }>(
        office,
        "/api/events/" + eventId,
      );
      expect(detail.positions.map((position) => position.state)).toEqual([
        "ACCEPTED",
        "ACCEPTED",
      ]);

      await expect(
        volunteer.getByText("Großer Raum", { exact: false }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Bearbeiten" }).click();
      const editing = page.getByRole("dialog");
      await editing.getByLabel("Beginn").fill(eventDay + "T11:00");
      await editing.getByLabel("Ende").fill(eventDay + "T11:45");
      await editing.getByLabel("Ort", { exact: true }).selectOption(house.id);
      await editing.getByRole("button", { name: "Speichern" }).click();
      await editing
        .getByRole("button", { name: "Änderung bestätigen" })
        .click();
      await expect(
        page.getByRole("main").getByText("Gemeindehaus", { exact: true }),
      ).toBeVisible();
      await expect(
        volunteer.getByText("Gemeindehaus", { exact: false }),
      ).toBeVisible();
      await expect(
        volunteer.getByText("11:00", { exact: false }),
      ).toBeVisible();
      for (const person of [
        requireFixture(people[0]),
        requireFixture(people[2]),
      ]) {
        expect(
          await mailText(
            mail(),
            person.email,
            "Termin geändert: Sonntagsgottesdienst M2",
          ),
        ).toContain("Gemeindehaus");
        expect(
          await matchingMail(
            mail(),
            person.email,
            "Termin geändert: Sonntagsgottesdienst M2",
          ),
        ).toHaveLength(1);
      }
      expect(
        await matchingMail(
          mail(),
          requireFixture(people[1]).email,
          "Termin geändert: Sonntagsgottesdienst M2",
        ),
      ).toHaveLength(0);

      const retained = await person("Anna", "Gemeinde");
      await page.goto(url() + "/personen/" + retained.id);
      await page
        .getByRole("button", { name: "Dubletten zusammenführen" })
        .click();
      const mergeDialog = page.getByRole("dialog");
      await choose(
        mergeDialog.getByRole("combobox", { name: "Weitere Person" }),
        "Anna Welcome",
      );
      await mergeDialog
        .getByRole("button", { name: "Personen zusammenführen" })
        .click();
      await expect(mergeDialog).toBeHidden();
      await page
        .getByRole("button", { name: "Mitgliedschaften und Einsätze anzeigen" })
        .click();
      await expect(
        page.getByText(/Welcome M2 · Mitglied · Aktiv/),
      ).toBeVisible();
      await expect(
        page.getByRole("link", { name: "Sonntagsgottesdienst M2" }),
      ).toHaveAttribute("href", "/events/" + eventId);
      await expect(
        page.getByText(/Begrüßung · Position 1 · Zugesagt/),
      ).toBeVisible();
      expect(
        (await volunteer.request.post(url() + "/api/auth/logout")).status(),
      ).toBe(201);
      await volunteer.getByRole("button", { name: "Aktualisieren" }).click();
      await expect(volunteer).toHaveURL(/\/anmelden\?weiter=/);
      await expect(volunteer.getByText("Sonntagsgottesdienst M2")).toHaveCount(
        0,
      );
    } finally {
      await volunteer.close();
    }
  } finally {
    await leaderPage.close();
  }
});

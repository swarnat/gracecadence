import assert from "node:assert/strict";
import { expect, test, url, mail, signIn } from "./fixtures";
import {
  post,
  get,
  fixtures,
  role,
  emailLink,
  invite,
  type ID,
  type Position,
} from "./support/api";
import { addDays, fromBerlin } from "../../apps/web/src/date";
import { nextSunday } from "./support/calendar";
import { mailText, matchingMail } from "../../apps/api/test/mailbox";
import { requireFixture } from "../fixture";
import { choose } from "./support/select";

test("nutzt Vorlagen, meldet Raumkonflikte, bündelt Mails und tauscht Dienste im richtigen Geltungsbereich", async ({
  adminPage: page,
  browser,
}) => {
  await page.goto(url() + "/kalender");
  const office = page.request;
  const { group, member, grant, person } = fixtures(office);
  const campus = await post(office, "/api/admin/directory/campuses", {
    name: "M4 Abnahmestandort",
  });
  const groupA = await post(office, "/api/event-groups", {
    name: "M4 Sonntag",
    campusId: campus.id,
  });
  const groupB = await post(office, "/api/event-groups", {
    name: "M4 Fremdgruppe",
    campusId: campus.id,
  });
  const hall = await post(office, "/api/venues", {
    name: "M4 Saal",
    campusId: campus.id,
    room: "Saal",
  });
  const house = await post(office, "/api/venues", {
    name: "M4 Gemeindehaus",
    campusId: campus.id,
    room: "Gemeindehaus",
  });
  const addRoom = (name: string, venueId: string) =>
    post(office, "/api/resources", {
      name,
      venueId,
      campusId: campus.id,
      kind: "ROOM",
      mode: "DIRECT",
      approvalGroupId: null,
    });
  const hallRoom = await addRoom("M4 Saalraum", hall.id);
  const houseRoom = await addRoom("M4 Hausraum", house.id);
  const team = await group("M4 Begrüßungsteam", "TEAM", {
    campusId: campus.id,
  });
  const rights = await group("M4 Tauschrechte", "USER");
  const category = await post(office, "/api/service-categories", {
    name: "M4 Abnahmedienste",
  });
  const service = await post(office, "/api/services", {
    name: "M4 Begrüßung",
    teamId: team.id,
    categoryId: category.id,
  });
  const type = await post(office, "/api/event-types", {
    name: "M4 Gottesdiensttyp",
    eventFields: [],
    entryFields: [],
    entriesEnabled: false,
  });
  const template = await post(
    office,
    `/api/event-groups/${groupA.id}/templates`,
    {
      name: "Sonntagsgottesdienst M4",
      venueId: hall.id,
      eventTypeId: type.id,
      durationMinutes: 60,
      services: [{ serviceId: service.id, count: 2 }],
      resourceIds: [],
    },
  );
  const [original, assigned, replacement] = await Promise.all(
    ["Antonia", "Bea", "Caro"].map((name) => person(name, "M4Test")),
  );
  assert(original && assigned && replacement);
  for (const person of [original, assigned, replacement])
    await member(team.id, person.id, role(team));
  for (const person of [original, replacement])
    await member(rights.id, person.id, role(rights));
  await grant(rights.id, "service.swap", "EVENT_GROUP", groupA.id);
  await grant(rights.id, "calendar.edit", "EVENT_GROUP", groupB.id);
  await grant(rights.id, "event.read", "EVENT_GROUP", groupB.id);
  const contexts = await Promise.all([
    browser.newContext(),
    browser.newContext(),
  ]);
  const [sourcePage, replacementPage] = await Promise.all(
    contexts.map((context) => context.newPage()),
  );
  try {
    assert(sourcePage && replacementPage);
    await invite(office, sourcePage, original);
    await invite(office, replacementPage, replacement);
    const sunday = nextSunday();
    const third = addDays(sunday, 14);
    const clear = {
      startsAt: fromBerlin(third + "T11:00"),
      endsAt: fromBerlin(third + "T12:00"),
    };
    await post(office, "/api/resources/bookings", {
      resourceId: houseRoom.id,
      purpose: "Belegung",
      ...clear,
    });
    const series = await post<{ id: string; eventIds: string[] }>(
      office,
      "/api/calendar/series",
      {
        title: "Sonntagsgottesdienst M4",
        eventGroupId: groupA.id,
        venueId: hall.id,
        templateId: template.id,
        rule: {
          frequency: "weekly",
          interval: 1,
          weekdays: [7],
          count: 4,
          localTime: "10:00",
          durationMinutes: 60,
          startDate: sunday,
        },
      },
    );
    expect(series.eventIds).toHaveLength(4);
    const [first, second, selected, fourth] = series.eventIds;
    assert(first && second && selected && fourth);
    type Event = ID & {
      appointment: { startsAt: string; endsAt: string; venueId: string };
      positions: Position[];
    };
    async function details(id: string) {
      return get<Event>(office, "/api/events/" + id);
    }
    const before = await Promise.all(series.eventIds.map(details));
    for (const event of before) {
      expect(event.positions.map(({ state }) => state)).toEqual([
        "OPEN",
        "OPEN",
      ]);
      const period = new URLSearchParams({
        eventId: event.id,
        startsAt: event.appointment.startsAt,
        endsAt: event.appointment.endsAt,
      });
      expect(
        await get(office, "/api/resources/bookings?" + period.toString()),
      ).toMatchObject([{ resourceId: hallRoom.id, status: "CONFIRMED" }]);
    }
    const selectedBefore = requireFixture(before[2]);
    for (const [index, person] of [original, assigned].entries()) {
      await post(
        office,
        `/api/positions/${requireFixture(selectedBefore.positions[index]).id}/request`,
        { personId: person.id },
      );
      const link = new URL(
        await emailLink(person.email, "Dienstanfrage: M4 Begrüßung"),
      );
      const token = new URLSearchParams(link.hash.slice(1)).get("token");
      await post(office, "/api/service-link/answer", {
        token,
        answer: "ACCEPTED",
      });
    }
    const agenda = await office.patch(
      url() + `/api/events/${selected}/agenda`,
      {
        data: {
          revision: 0,
          items: [
            {
              id: crypto.randomUUID(),
              title: "Einlass",
              duration: 10,
              notes: "",
              tasks: [{ title: "Tür öffnen", personId: original.id }],
              song: null,
            },
          ],
        },
      },
    );
    expect(agenda.status()).toBe(200);
    await signIn(sourcePage, original.email, "/meine-dienste");
    await signIn(replacementPage, replacement.email, "/meine-dienste");
    expect(
      (
        await replacementPage.request.get(url() + `/api/events/${selected}`)
      ).status(),
    ).toBe(403);
    expect(
      (
        await replacementPage.request.post(
          url() + `/api/events/${selected}/preview-change`,
          {
            data: {
              schedule: {
                title: "Sonntagsgottesdienst M4",
                venueId: house.id,
                ...clear,
              },
            },
          },
        )
      ).status(),
    ).toBe(403);
    await page.goto(url() + `/events/${selected}`);
    await page.getByRole("button", { name: "Bearbeiten", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Beginn", { exact: true }).fill(third + "T11:00");
    await dialog.getByLabel("Ende", { exact: true }).fill(third + "T12:00");
    await dialog.getByLabel("Ort", { exact: true }).selectOption(house.id);
    await dialog.getByLabel("Umfang der Änderung").selectOption("single");
    await dialog
      .getByRole("button", { name: "Speichern", exact: true })
      .click();
    await expect(
      dialog.getByText(/M4 Hausraum.*Ressource belegt/),
    ).toBeVisible();
    await expect(dialog.getByText(/Tür öffnen.*Antonia/)).toBeVisible();
    expect((await details(selected)).appointment.venueId).toBe(hall.id);
    await dialog.getByRole("button", { name: "Änderung bestätigen" }).click();
    await expect(page.getByText("M4 Hausraum", { exact: true })).toBeVisible();
    expect((await details(selected)).appointment).toMatchObject({
      venueId: house.id,
      ...clear,
    });
    for (const [index, id] of [first, second, fourth].entries())
      expect((await details(id)).appointment).toEqual(
        requireFixture(before[index === 2 ? 3 : index]).appointment,
      );
    for (const person of [original, assigned]) {
      await mailText(
        mail(),
        person.email,
        "Termin geändert: Sonntagsgottesdienst M4",
      );
      expect(
        await matchingMail(
          mail(),
          person.email,
          "Termin geändert: Sonntagsgottesdienst M4",
        ),
      ).toHaveLength(1);
    }
    const serviceCard = sourcePage.getByRole("article", {
      name: "M4 Begrüßung",
    });
    await serviceCard.getByRole("button", { name: "Tausch anbieten" }).click();
    const swapDialog = sourcePage.getByRole("dialog");
    await choose(
      swapDialog.getByLabel("Ersatzperson"),
      `${replacement.firstName} ${replacement.lastName}`,
    );
    await swapDialog.getByRole("button", { name: "Tausch anbieten" }).click();
    await expect(serviceCard.getByText("Tausch ausstehend")).toBeVisible();
    await page.reload();
    await expect(
      page.getByText("Tausch ausstehend", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Antonia M4Test", { exact: true }),
    ).toBeVisible();
    expect(await get(replacementPage.request, "/api/tasks")).toMatchObject({
      services: 1,
    });
    await replacementPage.goto(
      await emailLink(replacement.email, "Diensttausch: M4 Begrüßung"),
    );
    await replacementPage
      .getByRole("button", { name: "Tausch annehmen" })
      .click();
    await expect(
      replacementPage.getByText("Tausch bestätigt", { exact: true }),
    ).toBeVisible();
    await expect(serviceCard).toHaveCount(0);
    await replacementPage.getByRole("link", { name: "Meine Dienste" }).click();
    await expect(
      replacementPage
        .getByRole("article", { name: "M4 Begrüßung" })
        .getByText("Zugesagt", { exact: true }),
    ).toBeVisible();
    await page.reload();
    const swappedPosition = page.locator(".position-card").filter({
      has: page.getByText("Caro M4Test", { exact: true }),
    });
    await swappedPosition.getByText("Verlauf", { exact: true }).click();
    await expect(swappedPosition.getByRole("listitem")).toHaveText([
      /Antonia M4Test · Angefragt$/,
      /Antonia M4Test · Zugesagt$/,
      / · Tausch ausstehend$/,
      /Caro M4Test · Angefragt$/,
      /Caro M4Test · Zugesagt$/,
      / · Tausch bestätigt$/,
    ]);
    for (const person of [original, replacement]) {
      await mailText(
        mail(),
        person.email,
        "Diensttausch bestätigt: M4 Begrüßung",
      );
      expect(
        await matchingMail(
          mail(),
          person.email,
          "Diensttausch bestätigt: M4 Begrüßung",
        ),
      ).toHaveLength(1);
    }
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

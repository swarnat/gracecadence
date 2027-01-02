import { defaultBundles } from "../src/default-bundles";
import { requireFixture } from "../../../tests/fixture";
import type { BookingView } from "@gemeinde/contracts/resources";
import { describe, expect, it } from "vitest";
import { ADMIN } from "./environment";
import { mailText } from "./mailbox";
import { futureStart, futureEnd } from "./support/dates";
import { apiTest } from "./support/api";
import { discardQueuedMail } from "./support/mail-queue";

const { env, office, login, person, group, member, grant, invite } = apiTest();

describe("Ressourcen und Raumbuchungen", () => {
  it("schützt Ressourcen und bestätigt parallele Buchungen höchstens einmal", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Buchungsstandort",
    });
    const other = await office.add("/api/admin/directory/campuses", {
      name: "Fremder Buchungsstandort",
    });
    const approvers = await group("Fuhrparktest", "TEAM", {
      campusId: campus.id,
    });
    const grants = await group("Buchungstest-Rechte", "USER");
    const requester = await person("Buchungstest");
    await member(grants.id, requester.id, requireFixture(grants.roles[0]).id);
    await invite(requester.id, "buchungstest@example.test");
    const browser = await login("buchungstest@example.test");
    const route = "/api/resources";
    const input = {
      name: "Gemeindebus",
      campusId: campus.id,
      kind: "VEHICLE",
      mode: "APPROVAL",
      approvalGroupId: approvers.id,
      venueId: null,
    };
    expect(await browser.json(route)).toEqual([]);
    expect((await browser.call(route, "POST", input)).status).toBe(403);
    const resourceManager = await env.db.bundle.findUniqueOrThrow({
      where: { name: "Ressourcenmanager" },
      include: { revisions: true },
    });
    expect(resourceManager.entries).toEqual(defaultBundles.Ressourcenmanager);
    expect(resourceManager.revisions).toMatchObject([
      { entries: defaultBundles.Ressourcenmanager },
    ]);
    await office.add("/api/access/grants", {
      recipientId: grants.id,
      bundleId: resourceManager.id,
      scope: "CAMPUS",
      scopeId: other.id,
    });
    expect((await browser.call(route, "POST", input)).status).toBe(403);
    const resource = await office.add(route, input);
    expect(await browser.json(route)).toEqual([]);
    expect(
      (await browser.call(route + "/" + resource.id, "PATCH", input)).status,
    ).toBe(403);
    expect(
      (await browser.call(route + "/" + resource.id + "/archive", "PATCH"))
        .status,
    ).toBe(403);

    const time = { startsAt: futureStart, endsAt: futureEnd };
    const bookingInput = {
      ...time,
      resourceId: resource.id,
      purpose: "Ausflug",
    };
    expect(
      (await browser.call(route + "/availability", "POST", bookingInput))
        .status,
    ).toBe(403);
    expect(
      (await browser.call(route + "/bookings", "POST", bookingInput)).status,
    ).toBe(403);
    await grant(grants.id, "resource.book", "CAMPUS", campus.id);
    expect(
      await browser.json(route + "/availability", "POST", bookingInput),
    ).toEqual({ conflicts: [] });
    const first = await office.add<{ id: string; status: string }>(
      route + "/bookings",
      bookingInput,
    );
    const second = await browser.add<{ id: string; status: string }>(
      route + "/bookings",
      bookingInput,
    );
    expect([first.status, second.status]).toEqual(["REQUESTED", "REQUESTED"]);
    const decisionPath = (id: string) => route + "/bookings/" + id;
    expect(
      (
        await browser.call(decisionPath(first.id), "PATCH", {
          status: "CONFIRMED",
        })
      ).status,
    ).toBe(403);
    const decisions = await Promise.all(
      [first, second].map(({ id }) =>
        office.call(decisionPath(id), "PATCH", { status: "CONFIRMED" }),
      ),
    );
    expect(decisions.map(({ status }) => status).sort()).toEqual([200, 409]);
    const loser = requireFixture(decisions[0]).status === 409 ? first : second;
    const winner = loser === first ? second : first;
    expect(
      await env.db.booking.count({
        where: { resourceId: resource.id, status: "CONFIRMED" },
      }),
    ).toBe(1);
    expect(
      await env.db.booking.findUniqueOrThrow({ where: { id: loser.id } }),
    ).toMatchObject({
      status: "REQUESTED",
      decidedAt: null,
      decidedById: null,
    });
    expect(
      (
        await office.call(decisionPath(loser.id), "PATCH", {
          status: "CONFIRMED",
        })
      ).status,
    ).toBe(409);
    for (let replay = 0; replay < 2; replay++) {
      expect(
        await office.json(decisionPath(loser.id), "PATCH", {
          status: "REJECTED",
          reason: "Fahrzeug eingeplant",
        }),
      ).toMatchObject({ id: loser.id, status: "REJECTED" });
    }
    expect(
      await office.json(decisionPath(winner.id), "PATCH", {
        status: "CONFIRMED",
      }),
    ).toMatchObject({ id: winner.id, status: "CONFIRMED" });
    const audit = await env.db.auditLog.findMany({
      where: {
        model: "Booking",
        recordId: { in: [first.id, second.id] },
        operation: "UPDATE",
      },
      select: { recordId: true, after: true },
    });
    expect(audit).toHaveLength(2);
    expect(
      audit.find(({ recordId }) => recordId === winner.id)?.after,
    ).toMatchObject({ status: "CONFIRMED" });
    expect(
      audit.find(({ recordId }) => recordId === loser.id)?.after,
    ).toMatchObject({ status: "REJECTED" });
    const notifications = await env.db.outboundMail.findMany({
      where: {
        OR: [first, second].map(({ id }) => ({
          key: { startsWith: `booking:${id}:` },
        })),
      },
      select: { key: true },
    });
    // The time of the decision ends each key.
    expect(
      notifications
        .map(({ key }) => key.split(":").slice(0, 3).join(":"))
        .sort(),
    ).toEqual(
      [`booking:${winner.id}:CONFIRMED`, `booking:${loser.id}:REJECTED`].sort(),
    );
    const query = new URLSearchParams({ ...time, resourceId: resource.id });
    expect(await browser.json(route + "/bookings?" + query.toString())).toEqual(
      [],
    );
    expect(
      await office.json(route + "/availability", "POST", bookingInput),
    ).toMatchObject({ conflicts: [time] });
    await mailText(
      env.mailUrl,
      ADMIN,
      "Buchung " +
        (winner === first ? "bestätigt" : "abgelehnt") +
        ": Gemeindebus",
    );
    await mailText(
      env.mailUrl,
      "buchungstest@example.test",
      "Buchung " +
        (winner === second ? "bestätigt" : "abgelehnt") +
        ": Gemeindebus",
    );
  });

  it("bucht einen mit dem Eventort verknüpften Saal und gibt die Belegung beim Archivieren frei", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Automatische Buchungen",
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: "Events mit Saal",
      campusId: campus.id,
    });
    const venue = await office.add("/api/venues", {
      name: "Foyer",
      room: "Saal",
      campusId: campus.id,
    });
    const room = await office.add("/api/resources", {
      name: "Saal",
      campusId: campus.id,
      kind: "ROOM",
      mode: "DIRECT",
      approvalGroupId: null,
      venueId: venue.id,
    });
    const input = {
      title: "Event im Saal",
      eventGroupId: eventGroup.id,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    };
    const event = await office.add("/api/events", input);
    const bookingQuery = new URLSearchParams({
      eventId: event.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    expect(
      await office.json("/api/resources/bookings?" + bookingQuery.toString()),
    ).toMatchObject([{ resourceId: room.id, status: "CONFIRMED" }]);
    const overlap = await office.add("/api/events", {
      ...input,
      title: "Überlappendes Event",
    });
    expect(
      await office.json(
        "/api/resources/bookings?" +
          new URLSearchParams({
            ...Object.fromEntries(bookingQuery),
            eventId: overlap.id,
          }).toString(),
      ),
    ).toMatchObject([{ resourceId: room.id, status: "REQUESTED" }]);
    await office.json("/api/events/" + event.id + "/archive", "PATCH", {});
    expect(
      await office.json("/api/resources/bookings?" + bookingQuery.toString()),
    ).toEqual([]);
    expect(
      await office.json("/api/resources/availability", "POST", {
        resourceId: room.id,
        startsAt: futureStart,
        endsAt: futureEnd,
      }),
    ).toEqual({ conflicts: [] });
    const appointment = await office.add("/api/appointments", {
      title: "Einzeltermin im Saal",
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
    });
    expect(
      await env.db.booking.findFirst({
        where: {
          resourceId: room.id,
          eventId: null,
          startsAt: new Date(futureStart),
        },
      }),
    ).toMatchObject({ status: "CONFIRMED" });
    await office.json(
      "/api/appointments/" + appointment.id + "/archive",
      "PATCH",
    );
    expect(
      await office.json("/api/resources/availability", "POST", {
        resourceId: room.id,
        startsAt: futureStart,
        endsAt: futureEnd,
      }),
    ).toEqual({ conflicts: [] });
  });

  it("zeigt Anlass und Anfragende nur, wem sie zustehen", async () => {
    const campus = await office.add("/api/admin/directory/campuses", {
      name: "Buchungsanlass",
    });
    const venue = await office.add("/api/venues", {
      name: "Anlasshaus",
      room: "Saal",
      campusId: campus.id,
    });
    const room = await office.add("/api/resources", {
      name: "Anlasssaal",
      campusId: campus.id,
      kind: "ROOM",
      mode: "DIRECT",
      approvalGroupId: null,
      venueId: venue.id,
    });
    const time = { startsAt: futureStart, endsAt: futureEnd };
    const eventGroup = await office.add("/api/event-groups", {
      name: "Anlassevents",
      campusId: campus.id,
    });
    await office.add("/api/events", {
      ...time,
      title: "Taufe",
      eventGroupId: eventGroup.id,
      venueId: venue.id,
    });
    await office.add("/api/appointments", {
      ...time,
      title: "Bauausschuss",
      venueId: venue.id,
    });
    const circle = await group("Anlasskreis");
    await office.add(`/api/groups/${circle.id}/meetings`, {
      ...time,
      title: "Bibelabend",
      location: "",
      eventId: null,
      resourceIds: [room.id],
    });

    const users = await group("Anlassrechte", "USER");
    const email = "anlass@example.test";
    const reader = await person("Anlassleser", email);
    await member(users.id, reader.id, requireFixture(users.roles[0]).id);
    for (const right of ["resource.read", "resource.book"])
      await grant(users.id, right, "CAMPUS", campus.id);
    await invite(reader.id, email);
    const session = await login(email);
    const route = "/api/resources/bookings";
    const booking = { ...time, resourceId: room.id };
    expect((await session.call(route, "POST", booking)).status).toBe(400);
    expect(
      await session.json(route, "POST", { ...booking, purpose: "Umzug" }),
    ).toMatchObject({ occasion: { title: "Umzug" } });
    await office.add(route, { ...booking, purpose: "Geheimes Fest" });

    const query = new URLSearchParams(booking).toString();
    const shown = async (browser: typeof office) =>
      (await browser.json<BookingView[]>(route + "?" + query))
        .map(({ occasion, requestedBy }) =>
          [occasion?.title, occasion?.groupName, requestedBy && "Name"]
            .filter(Boolean)
            .join("|"),
        )
        .sort();
    expect(await shown(office)).toEqual([
      "Bauausschuss|Name",
      "Bibelabend|Anlasskreis|Name",
      "Geheimes Fest|Name",
      "Taufe|Name",
      "Umzug|Name",
    ]);
    // Only the own booking; the others are merely occupied.
    expect(await shown(session)).toEqual(["", "", "", "", "Umzug|Name"]);

    // Every right that shows the event in the calendar shows it here too.
    await grant(users.id, "service.read", "EVENT_GROUP", eventGroup.id);
    expect(await shown(session)).toEqual(["", "", "", "Taufe", "Umzug|Name"]);
    await grant(users.id, "calendar.read", "CAMPUS", campus.id);
    await member(circle.id, reader.id, requireFixture(circle.roles[0]).id);
    expect(await shown(session)).toEqual([
      "",
      "Bauausschuss",
      "Bibelabend|Anlasskreis",
      "Taufe",
      "Umzug|Name",
    ]);
    // The own booking gets another note; people have to be visible for it.
    const own = async () =>
      requireFixture(
        (await session.json<BookingView[]>(route + "?" + query)).find(
          ({ note }) => note,
        ),
      );
    const booked = await own();
    expect(booked.note).toEqual({ purpose: "Umzug", contactId: null });
    const helper = await person("Umzugshilfe");
    const annotate = (id: string) =>
      session.call(`${route}/${id}/note`, "PATCH", {
        purpose: "Umzug",
        contactId: helper.id,
      });
    expect((await annotate(booked.id)).status).toBe(404);
    await grant(users.id, "person.read");
    expect((await annotate(booked.id)).status).toBe(200);
    expect((await own()).bookedFor).toContain("Umzugshilfe");
    const foreign = (
      await office.json<BookingView[]>(route + "?" + query)
    ).find(({ occasion }) => occasion?.title === "Geheimes Fest");
    expect((await annotate(requireFixture(foreign).id)).status).toBe(403);
    expect(JSON.stringify(foreign)).toContain("Geheimes Fest");

    await grant(users.id, "resource.manage", "CAMPUS", campus.id);
    expect(await shown(session)).toEqual(await shown(office));
  });

  it.each([
    { requests: 2, rounds: 100 },
    { requests: 4, rounds: 12 },
  ])(
    "bestätigt von $requests parallelen Freigaben desselben Zeitraums genau eine",
    async ({ requests, rounds }) => {
      const campus = await office.add("/api/admin/directory/campuses", {
        name: `Parallele Freigaben ${requests}`,
      });
      const approvers = await group(`Freigabetest ${requests}`, "TEAM", {
        campusId: campus.id,
      });
      const resource = await office.add("/api/resources", {
        name: `Testfahrzeug ${requests}`,
        campusId: campus.id,
        kind: "VEHICLE",
        mode: "APPROVAL",
        approvalGroupId: approvers.id,
        venueId: null,
      });
      const rejections = Array.from({ length: requests - 1 });
      for (let iteration = 0; iteration < rounds; iteration++) {
        const startsAt = new Date(+new Date(futureStart) + iteration * 3600000);
        const endsAt = new Date(+startsAt + 3600000);
        const ids: string[] = [];
        for (let request = 0; request < requests; request++) {
          const { id } = await office.add("/api/resources/bookings", {
            resourceId: resource.id,
            purpose: "Freigabetest",
            startsAt,
            endsAt,
          });
          ids.push(id);
        }
        const decisions = await Promise.all(
          ids.map((id) =>
            office.call("/api/resources/bookings/" + id, "PATCH", {
              status: "CONFIRMED",
            }),
          ),
        );
        expect(
          decisions.map(({ status }) => status).sort(),
          `Freigaberunde ${iteration + 1}`,
        ).toEqual([200, ...rejections.map(() => 409)]);
        for (const rejected of decisions.filter(({ status }) => status === 409))
          expect(await rejected.json()).toMatchObject({
            error: {
              code: "conflict",
              message: "Die Ressource ist in diesem Zeitraum bereits belegt.",
            },
          });
        const persisted = await env.db.booking.findMany({
          where: { id: { in: ids } },
          select: { status: true },
        });
        expect(persisted.map(({ status }) => status).sort()).toEqual([
          "CONFIRMED",
          ...rejections.map(() => "REQUESTED"),
        ]);
      }
      const bookings = await env.db.booking.findMany({
        where: { resourceId: resource.id, status: "CONFIRMED" },
        select: { id: true, decidedAt: true },
      });
      await discardQueuedMail(
        env.db,
        bookings.map(
          ({ id, decidedAt }) =>
            `booking:${id}:CONFIRMED:${decidedAt?.toISOString()}`,
        ),
      );
    },
  );
});

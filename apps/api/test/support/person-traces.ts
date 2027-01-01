import { paragraphs } from "@gemeinde/contracts/rich-text";
import { randomUUID } from "node:crypto";
import type { apiTest } from "./api";
import { futureEnd, futureStart } from "./dates";

/** Records of the planning modules that refer to a person. */
export function serviceTraces({
  env,
  office,
  group,
}: ReturnType<typeof apiTest>) {
  /** Two services at an event with a task in its agenda, swaps and bookings. */
  return async function services(owner: string, other: string, label: string) {
    const { id: campusId } = await office.add("/api/admin/directory/campuses", {
      name: `${label}standort`,
    });
    const eventGroup = await office.add("/api/event-groups", {
      name: `${label}gruppe`,
      campusId,
    });
    const venue = await office.add("/api/venues", {
      name: `${label}saal`,
      room: "Saal",
      campusId,
    });
    const team = await group(`${label}team`, "TEAM", { campusId });
    const category = await office.add("/api/service-categories", {
      name: `${label}dienste`,
    });
    const service = await office.add("/api/services", {
      name: `${label}ton`,
      teamId: team.id,
      categoryId: category.id,
    });
    const event = await office.add("/api/events", {
      title: `${label}gottesdienst`,
      venueId: venue.id,
      startsAt: futureStart,
      endsAt: futureEnd,
      eventGroupId: eventGroup.id,
    });
    await office.json(`/api/events/${event.id}/demand`, "PATCH", {
      serviceId: service.id,
      count: 2,
    });
    const positions = await env.db.position.findMany({
      where: { eventId: event.id },
      orderBy: { number: "asc" },
    });
    const [first, second] = positions.map(({ id }) => id);
    if (!first || !second) throw new Error("Missing positions");
    const attempt = (positionId: string, personId: string) =>
      env.db.assignmentAttempt.create({
        data: {
          positionId,
          personId,
          state: "ACCEPTED",
          digest: randomUUID(),
          expiresAt: new Date(futureStart),
          reminderAt: new Date(futureStart),
        },
      });
    await env.db.position.updateMany({
      where: { id: { in: [first, second] } },
      data: { state: "SWAP_PENDING" },
    });
    const swap = (sourceAttemptId: string, positionId: string, by: string) => ({
      sourceAttemptId,
      positionId,
      offeredById: by,
      needsApproval: true,
      expiresAt: new Date(futureStart),
    });
    // One swap offers the service, the other one waits for approval.
    const own = await attempt(first, owner);
    await env.db.swapRequest.create({ data: swap(own.id, first, owner) });
    const theirs = await attempt(second, other);
    const taken = await env.db.swapRequest.create({
      data: {
        ...swap(theirs.id, second, other),
        status: "AWAITING_APPROVAL",
        replacementId: owner,
        proposedPersonId: owner,
      },
    });
    await env.db.swapOffer.create({
      data: { swapId: taken.id, personId: owner, digest: randomUUID() },
    });
    const agenda = await env.db.eventAgenda.create({
      data: {
        eventId: event.id,
        revision: 1,
        items: [
          {
            id: randomUUID(),
            title: "Begrüßung",
            duration: 5,
            notes: "",
            tasks: [{ title: "Ansage", personId: owner }],
            song: null,
          },
        ],
      },
    });
    await env.db.servicePreference.create({
      data: { personId: owner, serviceId: service.id, monthlyLimit: 1 },
    });
    const resource = await office.add("/api/resources", {
      name: `${label}beamer`,
      kind: "EQUIPMENT",
      mode: "DIRECT",
      campusId,
      venueId: null,
      approvalGroupId: null,
    });
    const booking = await env.db.booking.create({
      data: {
        resourceId: resource.id,
        startsAt: new Date(futureStart),
        endsAt: new Date(futureEnd),
        status: "REQUESTED",
        purpose: `${label}feier`,
        requestedById: owner,
        decidedById: owner,
      },
    });
    const post = await env.db.post.create({
      data: {
        groupId: team.id,
        title: `${label}beitrag`,
        text: paragraphs("Probe am Freitag"),
        authorId: owner,
      },
    });
    const page = {
      title: `${label}anleitung`,
      text: paragraphs("Zuerst die Tür"),
    };
    await env.db.wikiArea.create({
      data: {
        // Everybody reads areas without a group, also in other tests.
        groupId: team.id,
        name: `${label}wissen`,
        pages: {
          create: {
            ...page,
            plain: "Zuerst die Tür",
            versions: { create: { ...page, number: 1, authorId: owner } },
          },
        },
      },
    });
    const followUp = {
      title: `${label}aufgabe`,
      note: "Zum Kaffee einladen",
      dueOn: new Date(futureStart),
    };
    await env.db.followUp.create({
      data: {
        ...followUp,
        personId: owner,
        source: "CONTACT",
        consent: "Ich stimme zu",
      },
    });
    await env.db.followUp.create({
      data: { ...followUp, personId: other, responsibleId: owner },
    });
    // Once as the sender, once as a recipient among others.
    for (const senderId of [owner, other])
      await env.db.sentMessage.create({
        data: {
          channel: "LETTER",
          senderId,
          subject: `${label}brief`,
          text: "Hallo {{Vorname}}",
          recipients: { create: [{ personId: owner }] },
          letterFile: { create: { content: Buffer.from(`${label}pdf`) } },
        },
      });
    // One with the profile, one ordered as a guest with the same address.
    const { email } = await env.db.person.findUniqueOrThrow({
      where: { id: owner },
    });
    for (const subscriber of [{ personId: owner }, { email }])
      await env.db.newsletter.create({
        data: {
          name: `${label}rundbrief`,
          description: "",
          subscriptions: {
            create: { ...subscriber, token: randomUUID() },
          },
        },
      });
    const routine = await env.db.routine.create({
      data: {
        name: `${label}routine`,
        groupId: team.id,
        toState: "ACTIVE",
        taskTitle: `${label}anruf`,
        responsibleId: owner,
      },
    });
    await env.db.routineRun.create({
      data: {
        routineId: routine.id,
        eventId: randomUUID(),
        personId: owner,
        dueOn: new Date(futureStart),
      },
    });
    await env.db.contactRoute.create({
      data: { responsibleId: owner, campusId, position: 0 },
    });
    await env.db.notification.create({
      data: {
        personId: owner,
        category: "POST",
        subjectId: post.id,
        version: 1,
      },
    });
    await env.db.notificationPreference.create({
      data: { personId: owner, category: "POST", mail: "WEEKLY" },
    });
    await env.db.pushSubscription.create({
      data: {
        personId: owner,
        endpoint: "https://fcm.googleapis.com/fcm/send/" + owner,
        p256dh: "key",
        auth: "auth",
      },
    });
    const bookedFor = await env.db.booking.create({
      data: {
        resourceId: resource.id,
        startsAt: new Date(futureStart),
        endsAt: new Date(futureEnd),
        status: "REQUESTED",
        purpose: `${label}feier`,
        contactId: owner,
      },
    });
    return {
      first,
      second,
      swapId: taken.id,
      agendaId: agenda.id,
      booking,
      bookedFor,
      post,
    };
  };
}

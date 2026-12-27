import { offerDay } from "@gemeinde/contracts/registrations";
import type { Database, DatabaseReadClient } from "../../database";
import type { Mail } from "../../mail";
import { registrationPromotedMail } from "../../mail-kinds";
import { dateLabel, dayOf } from "../../primitives";
import { loadMembers } from "./placement";

/**
 * Whether somebody of the submission still has a place. A registration stays
 * confirmed when the staff records a leave or archives the person, so the
 * membership counts as well.
 */
async function hasPlace(
  db: DatabaseReadClient,
  registrationId: string,
  now: Date,
) {
  const bundle = await db.registrationBundle.findFirst({
    where: { registrations: { some: { id: registrationId } } },
    select: {
      offer: { select: { groupId: true, startsOn: true, endsOn: true } },
      registrations: {
        where: { state: "CONFIRMED" },
        select: { personId: true },
      },
    },
  });
  if (!bundle?.registrations.length) return false;
  const { groupId, startsOn, endsOn } = bundle.offer;
  const period = { startsOn: dateLabel(startsOn), endsOn: dateLabel(endsOn) };
  const members = await loadMembers(db, groupId, offerDay(period, dayOf(now)));
  return bundle.registrations.some(({ personId }) =>
    members.some(
      (member) => member.personId === personId && member.state === "ACTIVE",
    ),
  );
}

/** Drops the mail about a place that is gone before the mail is sent. */
export function registerPromotionMailCheck(db: Database, mail: Mail) {
  mail.registerDeliveryCheck(
    registrationPromotedMail,
    async ({ registrationId, personId }, { to }, now) => {
      const client = db.readClient("registrations");
      const recipient = await client.person.findFirst({
        where: { id: personId, archivedAt: null, email: to },
        select: { id: true },
      });
      return !!recipient && (await hasPlace(client, registrationId, now));
    },
  );
}

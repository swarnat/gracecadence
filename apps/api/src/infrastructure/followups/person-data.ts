import { transferFollowUps } from "@gemeinde/backend/followups";
import type { DisclosureOf } from "@gemeinde/contracts/disclosure";
import type { TransferFollowUpsCommand } from "@gemeinde/contracts/followups";
import type { FollowUpDatabase, FollowUpPorts } from "./ports";

/** Removes everything about the people; tasks for others lose their names. */
export const createFollowUpErasure =
  (db: FollowUpDatabase) => (personIds: string[]) =>
    db.joinOwnedWrite("followups", async ({ followUp, contactRoute }) => {
      const theirs = { in: personIds };
      await followUp.deleteMany({ where: { personId: theirs } });
      await followUp.updateMany({
        where: { responsibleId: theirs },
        data: { responsibleId: null },
      });
      await contactRoute.deleteMany({ where: { responsibleId: theirs } });
    });

export const createFollowUpTransfers =
  (db: FollowUpDatabase) => (command: TransferFollowUpsCommand) =>
    db.joinOwnedWrite("followups", ({ followUp, contactRoute }) =>
      transferFollowUps(command, {
        async move(personId, toPersonId) {
          await followUp.updateMany({
            where: { personId },
            data: { personId: toPersonId },
          });
          const responsible = {
            where: { responsibleId: personId },
            data: { responsibleId: toPersonId },
          };
          await followUp.updateMany(responsible);
          await contactRoute.updateMany(responsible);
        },
      }),
    );

export const createFollowUpDisclosure =
  (
    db: FollowUpDatabase,
    { days }: Pick<FollowUpPorts, "days">,
  ): DisclosureOf<"followUps" | "followUpRules"> =>
  (personIds) =>
    db.readOwned("followups", async (tx) => {
      const theirs = { in: personIds };
      const followUps = await tx.followUp.findMany({
        where: { OR: [{ personId: theirs }, { responsibleId: theirs }] },
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      });
      const routes = await tx.contactRoute.findMany({
        where: { responsibleId: theirs },
        include: {
          campus: { select: { name: true } },
          occasion: { select: { name: true } },
        },
        orderBy: [{ position: "asc" }, { id: "asc" }],
      });
      return {
        followUps: followUps.map((followUp) => {
          const { personId, title, dueOn, createdAt, completedAt } = followUp;
          const about = personIds.includes(personId);
          return {
            taskPart: about ? "ABOUT" : "RESPONSIBLE",
            title,
            createdAt: createdAt.toISOString(),
            dueOn: days.read(dueOn),
            completedAt: completedAt?.toISOString() ?? null,
            // What it says about somebody else stays out.
            note: about ? followUp.note : null,
            result: about ? followUp.result : null,
            consent: about ? followUp.consent : null,
          };
        }),
        followUpRules: routes.map(({ campus, occasion }) => ({
          campus: campus?.name ?? null,
          occasion: occasion?.name ?? null,
        })),
      };
    });

import {
  deleteAbsence,
  listAbsences,
  saveAbsence,
  savePreference,
  type AvailabilityStore,
} from "@gemeinde/backend/service-planning";
import type { Absence, Prisma } from "@prisma/client";
import { allows, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { activeMemberships, dateLabel, dateObject } from "../../primitives";
import { verifyWriteActor } from "../../security";
import type { AvailabilityUseCases } from "../../service-planning-command";

const absence = ({ id, from, through, reason }: Absence) => ({
  id,
  from: dateLabel(from),
  through: dateLabel(through),
  reason,
});
const eligible = (personId: string): Prisma.ServiceWhereInput => ({
  archivedAt: null,
  category: { archivedAt: null },
  team: {
    state: "ACTIVE",
    type: { purpose: "TEAM" },
    memberships: { some: { ...activeMemberships(), personId } },
  },
});
function store(tx: Prisma.TransactionClient): AvailabilityStore {
  return {
    async person(id) {
      const person = await tx.person.findFirst({
        where: { id, archivedAt: null },
        select: {
          campusId: true,
          memberships: {
            where: { ...activeMemberships(), group: { state: "ACTIVE" } },
            select: { groupId: true },
          },
        },
      });
      return (
        person && {
          campusId: person.campusId,
          groupIds: person.memberships.map(({ groupId }) => groupId),
        }
      );
    },
    async list(personId) {
      return (
        await tx.absence.findMany({
          where: { personId, archivedAt: null },
          orderBy: [{ from: "asc" }, { id: "asc" }],
        })
      ).map(absence);
    },
    async load(personId, id) {
      const row = await tx.absence.findFirst({
        where: { id, personId, archivedAt: null },
      });
      return row && absence(row);
    },
    async save(personId, { from, through, reason }, id) {
      const data = {
        from: dateObject(from),
        through: dateObject(through),
        reason,
      };
      return absence(
        id
          ? await tx.absence.update({ where: { id }, data })
          : await tx.absence.create({ data: { ...data, personId } }),
      );
    },
    async remove(id) {
      await tx.absence.update({
        where: { id },
        data: { archivedAt: new Date() },
      });
    },
    async preferences(personId) {
      const services = await tx.service.findMany({
        where: eligible(personId),
        select: { id: true, name: true, preferences: { where: { personId } } },
        orderBy: { name: "asc" },
      });
      return services.map(({ id, name, preferences: [row] }) => ({
        serviceId: id,
        serviceName: name,
        preference: row?.preference ?? null,
        monthlyLimit: row?.monthlyLimit ?? null,
      }));
    },
    async preference(personId, serviceId, input) {
      const service = await tx.service.findFirst({
        where: { id: serviceId, ...eligible(personId) },
        select: { name: true },
      });
      if (!service) return null;
      const record = { personId, serviceId };
      await tx.servicePreference.upsert({
        where: { personId_serviceId: record },
        create: { ...record, ...input },
        update: input,
      });
      return { ...input, serviceId, serviceName: service.name };
    },
  };
}
export function createAvailability(
  db: Database,
  auth: Auth,
  access: Access,
): AvailabilityUseCases {
  const context = (actor: Actor) => ({
    ...actor,
    edit: (target: Parameters<typeof allows>[2]) =>
      allows(actor.rights, "absence.edit", target),
    reason: (target: Parameters<typeof allows>[2]) =>
      allows(actor.rights, "person.read", target, 4),
  });
  const write = <T>(
    actor: Actor,
    work: (
      repo: AvailabilityStore,
      who: ReturnType<typeof context>,
    ) => Promise<T>,
  ) =>
    db.writeOwned(
      "service-planning",
      actor.personId,
      (tx) => work(store(tx), context(actor)),
      verifyWriteActor(auth, access, actor),
    );
  return {
    absences: (actor, id) =>
      db.readOwned("service-planning", (tx) =>
        listAbsences(store(tx), context(actor), id),
      ),
    save: (actor, personId, input, id) =>
      write(actor, (repo, who) =>
        saveAbsence(repo, who, input, { personId, id }),
      ),
    remove: (actor, personId, id) =>
      write(actor, (repo, who) => deleteAbsence(repo, who, personId, id)),
    preferences: (actor) =>
      db.readOwned("service-planning", (tx) =>
        store(tx).preferences(actor.personId),
      ),
    preference: (actor, serviceId, input) =>
      write(actor, (repo, who) => savePreference(repo, who, serviceId, input)),
  };
}

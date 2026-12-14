import {
  deleteAbsence,
  listAbsences,
  saveAbsence,
  savePreference,
  type AvailabilityStore,
} from "@gemeinde/backend/service-planning";
import { serviceCapabilities } from "@gemeinde/backend/service-planning";
import type { Absence, Prisma } from "@prisma/client";
import { principal, type Access, type Actor } from "../../access";
import type { Auth } from "../../auth";
import type { Database } from "../../database";
import { activeMemberships, dateLabel, dateObject } from "../../primitives";
import type {
  availabilityCommands,
  availabilityQueries,
} from "@gemeinde/contracts/service-planning";
import type { z } from "zod";
import type { WriteDeps } from "../write-transaction";
import { servicePlanningWrite } from "./write";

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
type PreferenceStore = Pick<AvailabilityStore, "preferences" | "preference">;

function preferenceStore(tx: Prisma.TransactionClient): PreferenceStore {
  return {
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

function store(tx: Prisma.TransactionClient): AvailabilityStore {
  return {
    ...preferenceStore(tx),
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
  };
}

/** The actor as the availability rules see it. */
function availabilityActor(actor: Actor) {
  const can = serviceCapabilities(principal(actor));
  return {
    ...actor,
    edit: can.canEditAbsence,
    reason: can.canReadAbsenceReason,
  };
}
type AvailabilityActor = ReturnType<typeof availabilityActor>;

function write<T>(
  deps: WriteDeps,
  actor: Actor,
  work: (repo: AvailabilityStore, who: AvailabilityActor) => Promise<T>,
) {
  return servicePlanningWrite(deps, actor, (tx) =>
    work(store(tx), availabilityActor(actor)),
  );
}

function read<T>(db: Database, work: (repo: AvailabilityStore) => Promise<T>) {
  return db.readOwned("service-planning", (tx) => work(store(tx)));
}

type Command<Kind extends keyof typeof availabilityCommands> = z.output<
  (typeof availabilityCommands)[Kind]
>;
type Query<Kind extends keyof typeof availabilityQueries> = z.output<
  (typeof availabilityQueries)[Kind]
>;

export function createAvailability(db: Database, auth: Auth, access: Access) {
  const deps: WriteDeps = { db, auth, access };
  return {
    absences: (actor: Actor, { personId }: Query<"absences">) =>
      read(db, (repo) =>
        listAbsences(repo, availabilityActor(actor), personId),
      ),
    create: (actor: Actor, { personId, input }: Command<"create">) =>
      write(deps, actor, (repo, who) =>
        saveAbsence(repo, who, input, { personId }),
      ),
    update: (actor: Actor, { personId, absenceId, input }: Command<"update">) =>
      write(deps, actor, (repo, who) =>
        saveAbsence(repo, who, input, { personId, id: absenceId }),
      ),
    remove: (actor: Actor, { personId, absenceId }: Command<"delete">) =>
      write(deps, actor, (repo, who) =>
        deleteAbsence(repo, who, personId, absenceId),
      ),
    preferences: (actor: Actor) =>
      read(db, (repo) => repo.preferences(actor.personId)),
    preference: (actor: Actor, { serviceId, input }: Command<"preference">) =>
      write(deps, actor, (repo, who) =>
        savePreference(repo, who, serviceId, input),
      ),
  };
}
export type AvailabilityUseCases = ReturnType<typeof createAvailability>;

import { UseCaseError, type Principal } from "@gemeinde/foundation";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import { resolveEffectivePermissions } from "@gemeinde/backend/access";
import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import {
  agendaPermissions,
  dto,
  matchesScope,
  permissions,
  type Permission,
  type Scope,
  type Target,
} from "@gemeinde/shared";
import type { Prisma } from "@prisma/client";
import type { z } from "zod";
import { ACCOUNT_READS, type AccountReads } from "./account-reads";
import { AUDIT_READS, type AuditReads } from "./audit-reads";
import { Database, type DatabaseReadClient } from "./database";
import {
  activeMemberships,
  berlinDayEnd,
  dateObject,
  dayOf,
} from "./primitives";

export type Effective = z.infer<typeof dto.effective>;
export type Actor = AccountActor;

/** The actor in the form the application layer checks permissions with. */
export function principal(actor: Actor): Principal<Permission, Target> {
  return {
    simulation: actor.simulation,
    allows: (permission, target, level) =>
      allows(actor.rights, permission, target, level),
  };
}

export function allows(
  rights: Effective[],
  permission: Permission,
  target?: Target,
  level = permissions[permission].level,
) {
  return rights.some(
    (right) =>
      right.permission === permission &&
      right.level >= level &&
      matchesScope(right.scope, target),
  );
}

export function assert(
  actor: Actor,
  permission: Permission,
  target?: Target,
  level?: number,
) {
  if (!allows(actor.rights, permission, target, level))
    throw new ForbiddenException("Für diese Aktion fehlt die Berechtigung.");
}

export function scopesFor(
  actor: Actor,
  permission: Permission,
  level = permissions[permission].level,
) {
  return actor.rights
    .filter((right) => right.permission === permission && right.level >= level)
    .map((right) => right.scope);
}

export function scoped<T>(
  scopes: Scope[],
  clauses: Partial<Record<Scope["kind"], (ids: string[]) => T>>,
): { OR?: T[] } {
  if (scopes.some((scope) => scope.kind === "GLOBAL")) return {};
  return {
    OR: Object.entries(clauses).flatMap(([kind, clause]) => {
      const ids = [
        ...new Set(
          scopes.flatMap((scope) =>
            scope.kind === kind && scope.id ? [scope.id] : [],
          ),
        ),
      ];
      return ids.length ? [clause(ids)] : [];
    }),
  };
}

export function personWhere(
  actor: Actor,
  permission: Permission = "person.read",
  level = permissions[permission].level,
) {
  return scoped<Prisma.PersonWhereInput>(scopesFor(actor, permission, level), {
    CAMPUS: (ids) => ({ campusId: { in: ids } }),
    GROUP: (ids) => ({
      memberships: { some: { ...activeMemberships(), groupId: { in: ids } } },
    }),
  });
}

export const eventDataVisibility = [
  "event.data.read",
  "event.data.edit",
] as const;
export const eventVisibility = [
  ...agendaPermissions,
  "event.read",
  "event.edit",
  "service.read",
  "service.assign",
  ...eventDataVisibility,
] as const;

export function eventWhere(actor: Actor, ...permissions: Permission[]) {
  const scopes = permissions.flatMap((permission) =>
    scopesFor(actor, permission),
  );
  return scoped<Prisma.EventWhereInput>(scopes, {
    CAMPUS: (ids) => ({ eventGroup: { campusId: { in: ids } } }),
    EVENT_GROUP: (ids) => ({ eventGroupId: { in: ids } }),
  });
}

export function groupWhere(actor: Actor, permission: Permission) {
  return scoped<Prisma.GroupWhereInput>(scopesFor(actor, permission), {
    GROUP: (ids) => ({ id: { in: ids } }),
    CAMPUS: (ids) => ({ campusId: { in: ids } }),
  });
}

export function hasUserMembership(tx: DatabaseReadClient, personId: string) {
  return tx.membership.findFirst({
    where: {
      personId,
      archivedAt: null,
      state: { in: ["ACTIVE", "PENDING"] },
      OR: [{ validTo: null }, { validTo: { gt: dateObject(dayOf()) } }],
      group: { type: { purpose: "USER" } },
    },
    select: { id: true },
  });
}

@Injectable()
export class Access {
  private readonly cache = new Map<
    string,
    { expires: number; revision: number; entries: Effective[] }
  >();

  constructor(
    private readonly db: Database,
    @Inject(AUDIT_READS) private readonly audit: AuditReads,
    @Inject(ACCOUNT_READS) private readonly accounts: AccountReads,
  ) {}

  async preserveAccessManagers<T>(
    work: () => Promise<T>,
    dates: string[] = [],
  ) {
    const today = dayOf();
    const effectiveDates = [
      ...new Set([today, ...dates.filter((date) => date > today)]),
    ];
    const hasManager = async (date: string) => {
      const members = await this.db.readClient("access").membership.findMany({
        where: {
          ...activeMemberships(date),
          person: { archivedAt: null },
          group: {
            state: { not: "ARCHIVED" },
            type: { purpose: "USER" },
            grants: { some: { scope: "GLOBAL", archivedAt: null } },
          },
        },
        distinct: ["personId"],
        select: { personId: true },
      });
      for (const { personId } of members)
        if (
          allows(
            await this.resolve(
              personId,
              date === today ? undefined : date,
              true,
            ),
            "access.manage",
          ) &&
          (await this.accounts.hasActiveAccount(personId))
        )
          return true;
      return false;
    };
    const protectedDates = [];
    for (const date of effectiveDates)
      if (await hasManager(date)) protectedDates.push(date);
    const result = await work();
    for (const date of protectedDates)
      if (!(await hasManager(date)))
        throw new UseCaseError(
          "conflict",
          "Mindestens eine Person muss die globale Rechteverwaltung behalten.",
        );
    return result;
  }

  async resolve(
    personId: string,
    at?: string,
    fresh = false,
  ): Promise<Effective[]> {
    const now = new Date();
    const day = at ?? dayOf(now);
    const key = personId + ":" + day;
    const cacheable = !at && !fresh;
    const cached = cacheable ? this.cache.get(key) : undefined;
    if (cached?.revision === this.db.revision && cached.expires > +now)
      return cached.entries;
    const revision = this.db.revision;
    const db = this.db.readClient("access");
    const atInstant = at ? berlinDayEnd(at) : now;
    if (at) {
      const person = await db.person.findUnique({
        where: { id: personId },
        select: { id: true, archivedAt: true },
      });
      if (
        !person ||
        (await this.audit.archivedPeopleAt([person], atInstant)).size
      )
        return [];
    }
    const memberships = await db.membership.findMany({
      where: {
        ...activeMemberships(day),
        personId,
        person: at ? undefined : { archivedAt: null },
      },
      include: {
        role: true,
        group: {
          include: {
            states: {
              where: { from: { lte: atInstant } },
              orderBy: { from: "desc" },
              take: 1,
            },
            grants: {
              where: {
                createdAt: { lte: atInstant },
                OR: [{ archivedAt: null }, { archivedAt: { gt: atInstant } }],
              },
              include: {
                bundle: {
                  include: {
                    revisions: {
                      where: { from: { lte: atInstant } },
                      orderBy: { from: "desc" },
                      take: 1,
                    },
                  },
                },
              },
            },
          },
        },
      },
    });
    const permissions = resolveEffectivePermissions(
      { name: "access.resolve-effective.v1", personId, at },
      memberships,
      atInstant,
    );
    const campusIds = permissions.flatMap(({ scope }) =>
      scope.kind === "CAMPUS" && scope.id ? [scope.id] : [],
    );
    const archived = new Set(
      campusIds.length
        ? (
            await db.campus.findMany({
              where: { id: { in: campusIds }, archivedAt: { lte: atInstant } },
              select: { id: true },
            })
          ).map(({ id }) => id)
        : [],
    );
    const result = permissions.filter(
      ({ scope }) =>
        scope.kind !== "CAMPUS" || !scope.id || !archived.has(scope.id),
    );
    if (cacheable) {
      if (this.cache.size >= 1000) this.cache.clear();
      this.cache.set(key, { revision, entries: result, expires: +now + 5000 });
    }
    return result;
  }
}

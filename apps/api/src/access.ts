import {
  effective,
  matchesScope,
  type Permission,
  permissions,
  type Scope,
  type Target,
} from "@gemeinde/contracts/access";
import { requireAllowed, second, type Principal } from "@gemeinde/foundation";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import {
  preserveAccessManagers,
  resolveEffectivePermissions,
} from "@gemeinde/backend/access";
import { Inject, Injectable } from "@nestjs/common";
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

export type Effective = z.infer<typeof effective>;
export type Actor = AccountActor;

/** The actor in the form the application layer checks permissions with. */
export function principal(
  actor: Pick<Actor, "rights" | "simulation">,
): Principal<Permission, Target> {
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
  requireAllowed(allows(actor.rights, permission, target, level));
}

export function scopesFor(
  actor: Pick<Actor, "rights">,
  permission: Permission,
  level = permissions[permission].level,
) {
  return actor.rights
    .filter((right) => right.permission === permission && right.level >= level)
    .map((right) => right.scope);
}

/**
 * Limits a query to the scopes. Without a suitable scope nothing matches: an
 * empty `OR` would not do, because Prisma drops it inside `AND` and then
 * returns every record.
 */
export function scoped<T>(
  scopes: Scope[],
  clauses: Partial<Record<Scope["kind"], (ids: string[]) => T>>,
): { OR?: (T | { id: { in: string[] } })[] } {
  if (scopes.some((scope) => scope.kind === "GLOBAL")) return {};
  const reachable = Object.entries(clauses).flatMap(([kind, clause]) => {
    const ids = [
      ...new Set(
        scopes.flatMap((scope) =>
          scope.kind === kind && scope.id ? [scope.id] : [],
        ),
      ),
    ];
    return ids.length ? [clause(ids)] : [];
  });
  return { OR: reachable.length ? reachable : [{ id: { in: [] } }] };
}

export function personWhere(
  actor: Pick<Actor, "rights">,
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

export function eventWhere(actor: Actor, ...permissions: Permission[]) {
  const scopes = permissions.flatMap((permission) =>
    scopesFor(actor, permission),
  );
  return scoped<Prisma.EventWhereInput>(scopes, {
    CAMPUS: (ids) => ({ eventGroup: { campusId: { in: ids } } }),
    EVENT_GROUP: (ids) => ({ eventGroupId: { in: ids } }),
  });
}

export function groupWhere(
  actor: Pick<Actor, "rights">,
  permission: Permission,
) {
  return scoped<Prisma.GroupWhereInput>(scopesFor(actor, permission), {
    GROUP: (ids) => ({ id: { in: ids } }),
    CAMPUS: (ids) => ({ campusId: { in: ids } }),
  });
}

/** Groups that grant rights are known only to those who manage them. */
export const withoutHiddenUserGroups = (
  actor: Pick<Actor, "rights">,
): Prisma.GroupWhereInput =>
  allows(actor.rights, "access.manage")
    ? {}
    : { type: { purpose: { not: "USER" } } };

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

  /** Rejects a change that removes the last global access manager. */
  async preserveAccessManagers<T>(
    work: () => Promise<T>,
    dates: string[] = [],
  ) {
    const today = dayOf();
    return preserveAccessManagers({
      today,
      dates,
      work,
      hasManager: (date) =>
        this.hasAccessManager(date === today ? undefined : date),
    });
  }

  private async hasAccessManager(at?: string) {
    const members = await this.db.readClient("access").membership.findMany({
      where: {
        ...activeMemberships(at),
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
        allows(await this.resolve(personId, at, true), "access.manage") &&
        (await this.accounts.hasActiveAccount(personId))
      )
        return true;
    return false;
  }

  /** Everybody with an account who has the permission for the target now. */
  async holders(permission: Permission, target: Target) {
    const db = this.db.readClient("access");
    const grants = await db.grant.findMany({
      where: { archivedAt: null },
      select: {
        recipientId: true,
        permission: true,
        bundle: { select: { entries: true } },
      },
    });
    const groupIds = grants
      .filter(
        (grant) =>
          grant.permission === permission ||
          JSON.stringify(grant.bundle?.entries ?? "").includes(
            JSON.stringify(permission),
          ),
      )
      .map(({ recipientId }) => recipientId);
    const members = await db.membership.findMany({
      where: { ...activeMemberships(), groupId: { in: groupIds } },
      distinct: ["personId"],
      select: { personId: true },
    });
    const holders: string[] = [];
    for (const { personId } of members)
      if (
        allows(await this.resolve(personId), permission, target) &&
        (await this.accounts.hasActiveAccount(personId))
      )
        holders.push(personId);
    return holders;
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
    if (at && (await this.archivedAt(db, personId, atInstant))) return [];
    const memberships = await loadMemberships(db, {
      personId,
      day,
      historic: !!at,
      atInstant,
    });
    const permissions = resolveEffectivePermissions(memberships, {
      atInstant,
      historic: !!at,
    });
    const result = await withoutArchivedCampuses(db, permissions, atInstant);
    if (cacheable) {
      if (this.cache.size >= permissionCache.maxEntries) this.cache.clear();
      this.cache.set(key, {
        revision,
        entries: result,
        expires: +now + permissionCache.ttl,
      });
    }
    return result;
  }

  private async archivedAt(
    db: DatabaseReadClient,
    personId: string,
    atInstant: Date,
  ) {
    const person = await db.person.findUnique({
      where: { id: personId },
      select: { id: true, archivedAt: true },
    });
    return (
      !person || (await this.audit.archivedPeopleAt([person], atInstant)).size
    );
  }
}

/** Bounds of the per-process cache of effective permissions. */
const permissionCache = { maxEntries: 1000, ttl: 5 * second } as const;

function loadMemberships(
  db: DatabaseReadClient,
  query: { personId: string; day: string; historic: boolean; atInstant: Date },
) {
  const { atInstant } = query;
  const asOf = { where: { from: { lte: atInstant } }, take: 1 } as const;
  return db.membership.findMany({
    where: {
      ...activeMemberships(query.day),
      personId: query.personId,
      person: query.historic ? undefined : { archivedAt: null },
    },
    include: {
      role: true,
      group: {
        include: {
          states: { ...asOf, orderBy: { from: "desc" } },
          grants: {
            where: {
              createdAt: { lte: atInstant },
              OR: [{ archivedAt: null }, { archivedAt: { gt: atInstant } }],
            },
            include: {
              bundle: {
                include: {
                  revisions: { ...asOf, orderBy: { from: "desc" } },
                },
              },
            },
          },
        },
      },
    },
  });
}

async function withoutArchivedCampuses(
  db: DatabaseReadClient,
  permissions: Effective[],
  atInstant: Date,
) {
  const campusIds = permissions.flatMap(({ scope }) =>
    scope.kind === "CAMPUS" && scope.id ? [scope.id] : [],
  );
  if (!campusIds.length) return permissions;
  const archived = new Set(
    (
      await db.campus.findMany({
        where: { id: { in: campusIds }, archivedAt: { lte: atInstant } },
        select: { id: true },
      })
    ).map(({ id }) => id),
  );
  return permissions.filter(
    ({ scope }) =>
      scope.kind !== "CAMPUS" || !scope.id || !archived.has(scope.id),
  );
}

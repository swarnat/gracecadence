import {
  changedFields,
  relationshipOf,
  type PersonDisclosureTransaction,
} from "@gemeinde/backend/people";
import type { DisclosureOf, PersonData } from "@gemeinde/contracts/disclosure";
import {
  peopleQuery,
  personFields,
  type PersonField,
} from "@gemeinde/contracts/people";
import { keysOf } from "@gemeinde/foundation";
import type { Prisma } from "@prisma/client";
import type { AccountReads } from "../../account-reads";
import type { AuditReads } from "../../audit-reads";
import type { Database } from "../../database";
import { dateLabel, instantLabel } from "../../primitives";
import { identity, mergedInto } from "./transactions";

/** What the other modules store about people, in the caller's transaction. */
export interface PersonDisclosures {
  readonly accounts: DisclosureOf<
    "accounts" | "sessions" | "accountLinks" | "calendarFeeds"
  >;
  readonly agenda: DisclosureOf<"agendaTasks">;
  readonly groups: DisclosureOf<"memberships" | "groupContacts">;
  readonly posts: DisclosureOf<"posts">;
  readonly wiki: DisclosureOf<"wikiVersions">;
  readonly followUps: DisclosureOf<"followUps" | "followUpRules">;
  readonly routines: DisclosureOf<"routines">;
  readonly messages: DisclosureOf<"messages">;
  readonly newsletters: DisclosureOf<"newsletters">;
  readonly notifications: DisclosureOf<
    "notifications" | "notificationSettings" | "pushDevices"
  >;
  readonly registrations: DisclosureOf<"registrations" | "submissions">;
  readonly resources: DisclosureOf<"bookings">;
  readonly servicePlanning: DisclosureOf<
    "services" | "swaps" | "absences" | "preferences"
  >;
}

export interface DisclosureDeps {
  readonly disclosures: PersonDisclosures;
  readonly accountReference: AccountReads["accountReference"];
  readonly audit: AuditReads;
  readonly logAccess: Database["logAccess"];
}

const fields = keysOf(personFields);
/** Length of a calendar day; the audit log stores it as a point in time. */
const dayLength = "YYYY-MM-DD".length;

type Tx = Prisma.TransactionClient;
type OwnSections =
  "profiles" | "relationships" | "savedViews" | "changes" | "activity";

async function profilesOf(
  tx: Tx,
  personIds: string[],
): Promise<PersonData["profiles"]> {
  const people = await tx.person.findMany({
    where: { id: { in: personIds } },
    include: {
      campus: { select: { name: true } },
      status: { select: { name: true } },
    },
  });
  return people
    .sort((a, b) => personIds.indexOf(a.id) - personIds.indexOf(b.id))
    .map((person) => ({
      firstName: person.firstName,
      lastName: person.lastName,
      birthDate: person.birthDate && dateLabel(person.birthDate),
      email: person.email,
      phone: person.phone,
      address: person.address,
      campus: person.campus?.name ?? null,
      status: person.status?.name ?? null,
      leaderNote: person.leaderNote,
      officeNote: person.officeNote,
      archivedAt: instantLabel(person.archivedAt),
    }));
}

async function relationshipsOf(tx: Tx, personIds: string[]) {
  const theirs = { in: personIds };
  const label = { select: { id: true, firstName: true, lastName: true } };
  const links = await tx.relationship.findMany({
    where: { OR: [{ sourceId: theirs }, { targetId: theirs }] },
    select: { source: label, target: label, kind: true, archivedAt: true },
  });
  return links.map((link) => {
    const { person, kind } = relationshipOf(link, (id) =>
      personIds.includes(id),
    );
    return {
      person: person.firstName + " " + person.lastName,
      kind,
      archivedAt: instantLabel(link.archivedAt),
    };
  });
}

async function savedViewsOf(
  tx: Tx,
  { accountReference }: DisclosureDeps,
  personIds: string[],
) {
  const accountIds: string[] = [];
  for (const personId of personIds) {
    const account = await accountReference(personId);
    if (account) accountIds.push(account.id);
  }
  const views = await tx.savedView.findMany({
    where: { accountId: { in: accountIds } },
    orderBy: { name: "asc" },
  });
  return views.map(({ name, filters, archivedAt }) => ({
    name,
    search: peopleQuery.safeParse(filters).data?.q ?? null,
    archivedAt: instantLabel(archivedAt),
  }));
}

/** Earlier values; ids of campuses and statuses appear as names. */
async function changesOf(
  tx: Tx,
  { audit }: DisclosureDeps,
  personIds: string[],
): Promise<PersonData["changes"]> {
  const select = { id: true, name: true } as const;
  const names = new Map(
    [
      ...(await tx.campus.findMany({ select })),
      ...(await tx.personStatus.findMany({ select })),
    ].map(({ id, name }) => [id, name]),
  );
  const shown = (field: PersonField, value: string | null) =>
    field === "birthDate"
      ? (value?.slice(0, dayLength) ?? null)
      : value && (names.get(value) ?? value);
  const changes: PersonData["changes"] = [];
  for (const personId of personIds)
    for (const { at, before, after } of await audit.personChanges(personId))
      for (const change of changedFields(fields, before, after))
        changes.push({
          at: at.toISOString(),
          field: change.field,
          before: shown(change.field, change.before),
          after: shown(change.field, change.after),
        });
  return changes;
}

async function ownData(
  tx: Tx,
  deps: DisclosureDeps,
  personIds: string[],
): Promise<Pick<PersonData, OwnSections>> {
  const activity = await deps.audit.activityOf(personIds);
  return {
    profiles: await profilesOf(tx, personIds),
    relationships: await relationshipsOf(tx, personIds),
    savedViews: await savedViewsOf(tx, deps, personIds),
    changes: await changesOf(tx, deps, personIds),
    activity: activity
      ? [
          {
            entries: activity.entries,
            first: activity.first.toISOString(),
            last: activity.last.toISOString(),
          },
        ]
      : [],
  };
}

export function disclosureTransaction(
  tx: Tx,
  deps: DisclosureDeps,
): PersonDisclosureTransaction {
  const { disclosures, logAccess } = deps;
  return {
    ...identity(tx),
    mergedInto: (personIds) => mergedInto(tx, personIds),
    collect: async (personIds) => ({
      ...(await ownData(tx, deps, personIds)),
      ...(await disclosures.accounts(personIds)),
      ...(await disclosures.groups(personIds)),
      ...(await disclosures.servicePlanning(personIds)),
      ...(await disclosures.agenda(personIds)),
      ...(await disclosures.posts(personIds)),
      ...(await disclosures.wiki(personIds)),
      ...(await disclosures.followUps(personIds)),
      ...(await disclosures.routines(personIds)),
      ...(await disclosures.messages(personIds)),
      ...(await disclosures.newsletters(personIds)),
      ...(await disclosures.notifications(personIds)),
      ...(await disclosures.registrations(personIds)),
      ...(await disclosures.resources(personIds)),
    }),
    log: (personId) =>
      logAccess({
        model: "Person",
        operation: "DISCLOSE",
        recordId: personId,
      }),
  };
}

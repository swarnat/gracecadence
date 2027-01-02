import {
  contactDefaults,
  contactDueDays,
  followUpsGetPublicFormQuery,
  followUpsRecordContactCommand,
  followUpsRequestContactCommand,
  followUpsUpdateSettingsCommand,
  type ContactForm,
  type ContactSettings,
  type ContactSettingsInput,
  type FollowUpsGetPublicFormQuery,
  type FollowUpsRecordContactCommand,
  type FollowUpsRequestContactCommand,
  type FollowUpsUpdateSettingsCommand,
  type GroupContactOf,
  type PublicContactForm,
  type StaffContactInput,
} from "@gemeinde/contracts/followups";
import {
  assertRevision,
  assertWritable,
  parseInput,
  requireFound,
  requirePermission,
  shiftDay,
  UseCaseError,
} from "@gemeinde/foundation";
import { routeFor } from "../domain/routing.js";
import { manageFollowUps, type FollowUpActor } from "./capabilities.js";
import { done, type Announcements } from "./followups.js";

type Settings = Omit<ContactSettings, "routes"> & {
  routes: ContactSettingsInput["routes"];
};
type NewContact = Omit<StaffContactInput, "campusId" | "occasionId"> & {
  campusId: string | null;
  title: string;
  dueOn: string;
  responsibleId: string | null;
  /** What the guest agreed to; null for a request somebody else entered. */
  consent: string | null;
};
/** Reads and writes of one transaction. */
export interface ContactTransaction extends Announcements {
  exists(id: string): Promise<boolean>;
  /** Null until somebody saved them. */
  loadSettings(): Promise<Settings | null>;
  campuses(): Promise<{ id: string; name: string }[]>;
  hasAccount(personId: string): Promise<boolean>;
  /** Creates the guest and the follow-up with the id of the request. */
  createContact(input: NewContact): Promise<{ notices: number }>;
  saveSettings(input: ContactSettingsInput): Promise<void>;
  contactOf: GroupContactOf;
}
interface ContactWrites {
  today(): string;
  inTransaction<T>(work: (tx: ContactTransaction) => Promise<T>): Promise<T>;
}
export type ContactReads = Pick<
  ContactTransaction,
  "loadSettings" | "campuses"
>;

const defaults: Settings = {
  ...contactDefaults,
  occasions: [],
  routes: [],
  revision: 0,
};
const settingsOf = async (reads: Pick<ContactReads, "loadSettings">) =>
  (await reads.loadSettings()) ?? defaults;

const requestTitle = "Kontaktanfrage";
/** Longest title of a follow-up. */
const titleLength = 150;

/** Whoever lost the account could not open the follow-up. */
async function firstWithAccount(
  tx: Pick<ContactTransaction, "hasAccount">,
  personIds: (string | undefined)[],
) {
  for (const personId of personIds)
    if (personId && (await tx.hasAccount(personId))) return personId;
  return null;
}

/** A request about a group belongs to the campus of the group. */
async function aboutGroup(
  tx: ContactTransaction,
  groupId: string,
): Promise<{
  group: NonNullable<Awaited<ReturnType<GroupContactOf>>>;
  campusId: string | null;
}> {
  const group = await tx.contactOf(groupId);
  if (!group)
    throw UseCaseError.invalid(
      "Für diese Gruppe gibt es keinen öffentlichen Kontakt mehr. Nutze das allgemeine Kontaktformular.",
    );
  const campus = (await tx.campuses()).find(({ id }) => id === group.campusId);
  return { group, campusId: campus?.id ?? null };
}

async function enter(
  { campusId, occasionId, ...input }: StaffContactInput,
  tx: ContactTransaction,
  {
    settings,
    today,
    consent,
    actorId,
    group,
  }: {
    settings: Settings;
    today: string;
    consent: string | null;
    actorId?: string;
    group?: Awaited<ReturnType<GroupContactOf>>;
  },
) {
  const occasion = settings.occasions.find(({ id }) => id === occasionId);
  const campuses = campusId ? await tx.campuses() : [];
  if (
    (occasionId && !occasion) ||
    (campusId && !campuses.some(({ id }) => id === campusId))
  )
    throw UseCaseError.invalid(
      "Dieser Standort oder Anlass steht nicht mehr zur Auswahl. Lade die Seite neu.",
    );
  const responsibleId = await firstWithAccount(tx, [
    group?.personId,
    routeFor(settings.routes, { campusId, occasionId })?.responsibleId,
  ]);
  const subject = group?.name ?? occasion?.name;
  const { notices } = await tx.createContact({
    ...input,
    campusId,
    consent,
    responsibleId,
    title: (subject ? `${requestTitle}: ${subject}` : requestTitle).slice(
      0,
      titleLength,
    ),
    dueOn: shiftDay(today, contactDueDays),
  });
  await tx.announce(
    { id: input.id, responsibleId, target: { campusId } },
    notices,
    actorId,
  );
}

export async function requestContact(
  command: FollowUpsRequestContactCommand,
  port: ContactWrites,
) {
  const {
    input: { website, groupId, ...input },
  } = parseInput(followUpsRequestContactCommand, command);
  await port.inTransaction(async (tx) => {
    const settings = await settingsOf(tx);
    if (!settings.enabled) throw UseCaseError.notFound();
    // A program that filled in the trap learns nothing.
    if (website || (await tx.exists(input.id))) return;
    const details = {
      settings,
      today: port.today(),
      consent: settings.consent,
    };
    if (!groupId) return enter(input, tx, details);
    const { group, campusId } = await aboutGroup(tx, groupId);
    await enter({ ...input, campusId, occasionId: null }, tx, {
      ...details,
      group,
    });
  });
  return done;
}

export function recordContact(
  actor: FollowUpActor,
  command: FollowUpsRecordContactCommand,
  port: ContactWrites,
) {
  const { input } = parseInput(followUpsRecordContactCommand, command);
  assertWritable(actor);
  requirePermission(actor, manageFollowUps, { campusId: input.campusId });
  return port.inTransaction(async (tx) => {
    if (!(await tx.exists(input.id)))
      await enter(input, tx, {
        settings: await settingsOf(tx),
        today: port.today(),
        consent: null,
        actorId: actor.personId,
      });
    return done;
  });
}

export async function getPublicForm(
  query: FollowUpsGetPublicFormQuery,
  port: ContactReads & { parish(): Promise<string>; contactOf: GroupContactOf },
): Promise<PublicContactForm> {
  const { groupId } = parseInput(followUpsGetPublicFormQuery, query);
  const { enabled, intro, consent, occasions } = await settingsOf(port);
  const parish = await port.parish();
  if (!enabled)
    return {
      parish,
      enabled,
      intro: "",
      consent: "",
      occasions: [],
      campuses: [],
      group: null,
    };
  const shown = { parish, enabled, intro, consent };
  if (groupId) {
    const { name } = requireFound(await port.contactOf(groupId));
    return { ...shown, occasions: [], campuses: [], group: name };
  }
  const campuses = await port.campuses();
  return { ...shown, occasions, campuses, group: null };
}

/** Offers the campuses for which the actor may enter requests. */
export async function getContactForm(
  actor: FollowUpActor,
  port: ContactReads & { managesSome(): boolean },
): Promise<ContactForm> {
  if (!port.managesSome()) throw UseCaseError.forbidden();
  const { occasions } = await settingsOf(port);
  const campuses = (await port.campuses()).filter(({ id }) =>
    actor.allows(manageFollowUps, { campusId: id }),
  );
  return { occasions, campuses };
}

export async function getContactSettings(
  actor: FollowUpActor,
  port: Pick<ContactReads, "loadSettings"> & {
    names(
      personIds: string[],
    ): Promise<ContactSettings["routes"][number]["responsible"][]>;
  },
): Promise<ContactSettings> {
  requirePermission(actor, "settings.manage");
  const { routes, ...settings } = await settingsOf(port);
  const people = await port.names(
    routes.map(({ responsibleId }) => responsibleId),
  );
  return {
    ...settings,
    routes: routes.flatMap((route) => {
      const responsible = people.find(({ id }) => id === route.responsibleId);
      return responsible ? [{ ...route, responsible }] : [];
    }),
  };
}

export function updateContactSettings(
  actor: FollowUpActor,
  command: FollowUpsUpdateSettingsCommand,
  port: ContactWrites,
) {
  const { input } = parseInput(followUpsUpdateSettingsCommand, command);
  assertWritable(actor);
  requirePermission(actor, "settings.manage");
  return port.inTransaction(async (tx) => {
    const { revision, routes: present } = await settingsOf(tx);
    assertRevision(revision, input.revision);
    const campuses = await tx.campuses();
    const kept = new Set(present.map(({ campusId }) => campusId));
    for (const { campusId, responsibleId } of input.routes) {
      if (
        campusId &&
        !kept.has(campusId) &&
        !campuses.some(({ id }) => id === campusId)
      )
        throw UseCaseError.invalid("Diesen Standort gibt es nicht mehr.");
      if (!(await tx.hasAccount(responsibleId)))
        throw UseCaseError.invalid(
          "Zuständig kann nur sein, wer ein Konto hat.",
        );
    }
    await tx.saveSettings(input);
    return done;
  });
}

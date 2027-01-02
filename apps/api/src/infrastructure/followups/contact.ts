import {
  getContactForm,
  getContactSettings,
  getPublicForm,
  recordContact,
  requestContact,
  updateContactSettings,
  type ContactReads,
  type ContactTransaction,
} from "@gemeinde/backend/followups";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import type {
  FollowUpsGetPublicFormQuery,
  FollowUpsRecordContactCommand,
  FollowUpsRequestContactCommand,
  FollowUpsUpdateSettingsCommand,
} from "@gemeinde/contracts/followups";
import type { FollowUpDatabase, FollowUpPorts, Tx } from "./ports";
import { announcements, hasAccount, personName } from "./records";

/** There is one form for the whole parish. */
const formId = "contact";
const byPosition = [{ position: "asc" }, { id: "asc" }] as const;

const reads = (tx: Tx): ContactReads => ({
  async loadSettings() {
    const form = await tx.contactForm.findUnique({ where: { id: formId } });
    if (!form) return null;
    const { enabled, intro, consent, revision } = form;
    const occasions = await tx.contactOccasion.findMany({
      select: { id: true, name: true },
      orderBy: [...byPosition],
    });
    const routes = await tx.contactRoute.findMany({
      select: { campusId: true, occasionId: true, responsibleId: true },
      orderBy: [...byPosition],
    });
    return { enabled, intro, consent, revision, occasions, routes };
  },
  campuses: () =>
    tx.campus.findMany({
      where: { archivedAt: null },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
});

async function saveSettings(
  tx: Tx,
  input: FollowUpsUpdateSettingsCommand["input"],
) {
  const { enabled, intro, consent, occasions, routes } = input;
  await tx.contactRoute.deleteMany();
  await tx.contactOccasion.deleteMany({
    where: { id: { notIn: occasions.map(({ id }) => id) } },
  });
  for (const [position, { id, name }] of occasions.entries())
    await tx.contactOccasion.upsert({
      where: { id },
      create: { id, name, position },
      update: { name, position },
    });
  for (const [position, route] of routes.entries())
    await tx.contactRoute.create({ data: { ...route, position } });
  await tx.contactForm.upsert({
    where: { id: formId },
    create: { id: formId, enabled, intro, consent, revision: 1 },
    update: { enabled, intro, consent, revision: { increment: 1 } },
  });
}

const transaction = (tx: Tx, ports: FollowUpPorts): ContactTransaction => ({
  ...reads(tx),
  ...announcements(ports),
  contactOf: ports.contactOf,
  exists: async (id) =>
    !!(await tx.followUp.findUnique({ where: { id }, select: { id: true } })),
  hasAccount: (id) => hasAccount(tx, id),
  async createContact({
    firstName,
    lastName,
    email,
    phone,
    campusId,
    message,
    dueOn,
    ...followUp
  }) {
    const guest = { firstName, lastName, email, phone, campusId };
    const [personId = ""] = await ports.createGuests([
      { ...guest, birthDate: null, child: false },
    ]);
    return tx.followUp.create({
      data: {
        ...followUp,
        personId,
        note: message,
        source: "CONTACT",
        dueOn: ports.days.write(dueOn),
      },
      select: { id: true, notices: true },
    });
  },
  saveSettings: (input) => saveSettings(tx, input),
});

export function createContactUseCases(
  db: FollowUpDatabase,
  ports: FollowUpPorts,
) {
  const writes = (actor: AccountActor | null) => ({
    today: () => ports.days.today(),
    inTransaction: <T>(work: (tx: ContactTransaction) => Promise<T>) =>
      db.writeOwned(
        "followups",
        actor?.personId ?? null,
        (tx) => work(transaction(tx, ports)),
        actor ? ports.verify(actor) : undefined,
      ),
  });
  return {
    request: (command: FollowUpsRequestContactCommand) =>
      requestContact(command, writes(null)),
    record: (actor: AccountActor, command: FollowUpsRecordContactCommand) =>
      recordContact(ports.principal(actor), command, writes(actor)),
    updateSettings: (
      actor: AccountActor,
      command: FollowUpsUpdateSettingsCommand,
    ) => updateContactSettings(ports.principal(actor), command, writes(actor)),
    publicForm: (query: FollowUpsGetPublicFormQuery) =>
      db.readOwned("followups", (tx) =>
        getPublicForm(query, {
          ...reads(tx),
          parish: async () =>
            (await tx.settings.findFirst({ select: { name: true } }))?.name ??
            "",
          contactOf: ports.contactOf,
        }),
      ),
    form: (actor: AccountActor) =>
      db.readOwned("followups", (tx) =>
        getContactForm(ports.principal(actor), {
          ...reads(tx),
          managesSome: () =>
            actor.rights.some(
              ({ permission }) => permission === "followup.manage",
            ),
        }),
      ),
    settings: (actor: AccountActor) =>
      db.readOwned("followups", (tx) =>
        getContactSettings(ports.principal(actor), {
          ...reads(tx),
          names: (ids) =>
            tx.person.findMany({
              where: { id: { in: ids } },
              select: personName,
            }),
        }),
      ),
  };
}
export type ContactUseCases = ReturnType<typeof createContactUseCases>;

import type {
  MergePeopleCommand,
  PersonViewCommand,
  PersonCommand,
  ImportPeopleCommand,
  PersonImportPreview,
  PreviewPeopleImportQuery,
  RelationshipCommand,
  SendInvitationCommand,
} from "@gemeinde/contracts/people";
import type { SavedView } from "@prisma/client";
import type { Actor } from "./access";
import type { InvitationStatus } from "@gemeinde/backend/accounts";
import type { filterPerson } from "./primitives";

export const PEOPLE_COMMANDS = Symbol("people commands");

type PersonResult = ReturnType<typeof filterPerson> | { id: string };
type RelationshipResult = {
  id: string;
  kind: "SPOUSE" | "PARENT" | "CHILD";
  person: { id: string; firstName: string; lastName: string };
};
type InvitationResult = Promise<InvitationStatus | null>;
export interface PeopleCommands {
  merge(actor: Actor, command: MergePeopleCommand): Promise<{ ok: true }>;
  changeView(
    actor: Actor,
    command: PersonViewCommand,
  ): Promise<SavedView | { ok: true }>;
  listViews(actor: Actor): Promise<SavedView[]>;

  importCsv(
    actor: Actor,
    command: ImportPeopleCommand,
  ): Promise<{ count: number }>;
  previewImport(
    actor: Actor,
    query: PreviewPeopleImportQuery,
  ): Promise<PersonImportPreview>;

  changePerson(
    actor: Actor,
    command: PersonCommand,
  ): Promise<PersonResult | { archived: boolean }>;
  changeRelationship(
    actor: Actor,
    command: RelationshipCommand,
  ): Promise<RelationshipResult | { ok: true }>;
  sendInvitation(
    actor: Actor,
    command: SendInvitationCommand,
  ): InvitationResult;
  getInvitation(actor: Actor, personId: string): InvitationResult;
}

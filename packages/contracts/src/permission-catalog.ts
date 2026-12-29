export const scopes = ["GLOBAL", "GROUP", "EVENT_GROUP", "CAMPUS"] as const;
export type ScopeKind = (typeof scopes)[number];
export type Scope = { kind: ScopeKind; id?: string };
export type Target = {
  groupIds?: string[];
  eventGroupId?: string;
  campusId?: string | null;
};

const global = ["GLOBAL"] as const;
const people = ["GLOBAL", "GROUP", "CAMPUS"] as const;
const events = ["GLOBAL", "EVENT_GROUP", "CAMPUS"] as const;
const campus = ["GLOBAL", "CAMPUS"] as const;

function entry(description: string, scopes: readonly ScopeKind[], level = 1) {
  return { description, scopes, level };
}

export const permissions = {
  "settings.manage": entry("Gemeindeeinstellungen verwalten", global, 5),
  "audit.read": entry("Audit-Log einsehen", global, 5),
  "access.manage": entry("Rollen und Rechte verwalten", global, 5),
  "access.simulate": entry("Rechte erklären und Sicht simulieren", global, 5),
  "person.read": entry("Personen und freigegebene Felder sehen", people),
  "person.edit": entry("Personen und freigegebene Felder bearbeiten", people),
  "person.archive": entry("Personen archivieren und reaktivieren", global, 5),
  "person.delete": entry("Personen endgültig löschen", global, 5),
  "person.disclose": entry("Datenauskunft zu Personen erstellen", global, 5),
  "person.invite": entry("Personen zu einem Konto einladen", people, 3),
  "person.import": entry("Personen importieren", global, 5),
  "person.export": entry("Personen exportieren", people),
  "person.merge": entry("Dubletten zusammenführen", global, 5),
  "group.read": entry("Gruppen und Mitglieder sehen", people),
  "group.edit": entry("Gruppen verwalten", people, 4),
  "group.type.manage": entry("Gruppentypen verwalten", global, 5),
  "membership.edit": entry("Mitgliedschaften pflegen", people, 4),
  "meeting.read": entry("Gruppentreffen einsehen", people),
  "meeting.edit": entry("Gruppentreffen pflegen", people, 4),
  "attendance.edit": entry("Anwesenheit erfassen", people, 4),
  "eventGroup.read": entry("Eventgruppen sehen", events),
  "eventGroup.manage": entry("Eventgruppen verwalten", campus, 4),
  "calendar.read": entry("Kalender sehen", events),
  "calendar.edit": entry("Kalendertermine bearbeiten", events, 4),
  "event.read": entry("Events sehen", events),
  "event.edit": entry("Events anlegen und bearbeiten", events, 4),
  "event.data.read": entry(
    "Zusatzinfos und Einträge zu Veranstaltungen sehen",
    events,
    3,
  ),
  "event.data.edit": entry(
    "Zusatzinfos und Einträge zu Veranstaltungen bearbeiten",
    events,
    4,
  ),
  "venue.manage": entry("Veranstaltungsorte verwalten", campus, 4),
  "resource.read": entry("Ressourcen sehen", campus),
  "resource.book": entry("Ressourcen buchen", campus),
  "resource.approve": entry("Buchungen freigeben", people, 4),
  "resource.manage": entry("Ressourcen verwalten", campus, 4),
  "service.manage": entry("Dienstkatalog verwalten", people, 4),
  "service.read": entry("Dienstplan sehen", events),
  "service.assign": entry("Dienstbedarf und Besetzung verwalten", events, 4),
  "service.respond": entry("Auf eigene Dienstanfragen antworten", events),
  "service.swap": entry("Diensttausch verwalten", events),
  "absence.edit": entry("Abwesenheiten pflegen", [...events, "GROUP"]),
  "agenda.read": entry("Ablaufplan sehen", events),
  "agenda.edit": entry("Ablaufplan bearbeiten", events, 4),
  "agenda.assign": entry("Aufgaben im Ablauf zuweisen", events, 4),
  "song.read": entry("Lieddatenbank sehen", events),
  "song.edit": entry("Lieder bearbeiten", global, 4),
  "song.assign": entry("Lieder im Ablauf zuordnen", events, 4),
  "registration.read": entry("Anmeldungen sehen", people, 3),
  "registration.apply": entry("Anmeldungen abgeben", people),
  "registration.manage": entry(
    "Anmeldungen und Warteliste bearbeiten",
    people,
    4,
  ),
  "registration.publish": entry("Anmeldeangebote veröffentlichen", people, 4),
  "checkin.perform": entry("Check-in und Abholung erfassen", people, 4),
  "post.read": entry("Gruppenbeiträge sehen", people),
  "post.edit": entry("Gruppenbeiträge bearbeiten", people, 4),
  "post.publish": entry("Gruppenbeiträge veröffentlichen", people, 4),
  "mail.send": entry("E-Mail an sichtbare Personen senden", people, 3),
  "mail.template.manage": entry("Mailvorlagen verwalten", global, 4),
  "newsletter.manage": entry("Newsletter verwalten", people, 4),
  "wiki.read": entry("Wiki sehen", people),
  "wiki.edit": entry("Wiki bearbeiten", people, 4),
  "document.manage": entry(
    "Dokumente verwalten und veröffentlichen",
    global,
    4,
  ),
  "announcement.manage": entry(
    "Abkündigungen hochladen und löschen",
    global,
    4,
  ),
  "announcement.download": entry(
    "Abkündigungsvideo erstellen und herunterladen",
    global,
  ),
  "followup.read": entry("Begleitungsaufgaben sehen", people, 4),
  "followup.manage": entry("Begleitungsaufgaben verwalten", people, 4),
  "routine.manage": entry("Routinen konfigurieren", people, 4),
  "chat.use": entry("Gruppenchat nutzen", people),
  "report.read": entry("Auswertungen sehen", campus, 4),
  "public.publish": entry("Öffentliche Inhalte freigeben", events, 4),
  "finance.read": entry("Finanzdaten sehen", global, 5),
  "finance.manage": entry("Finanzen verwalten", global, 5),
  "integration.manage": entry("Integrationen verwalten", global, 5),
};

export type Permission = keyof typeof permissions;
export type PermissionEntry = { permission: Permission; level?: number };

export function matchesScope(scope: Scope, target: Target = {}): boolean {
  switch (scope.kind) {
    case "GLOBAL":
      return true;
    case "GROUP":
      return !!scope.id && !!target.groupIds?.includes(scope.id);
    case "EVENT_GROUP":
      return !!scope.id && scope.id === target.eventGroupId;
    case "CAMPUS":
      return !!scope.id && scope.id === target.campusId;
  }
}

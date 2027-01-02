import type { AdminAreaKey } from "../pages/admin/keys";

export const admin = {
  title: "Verwaltung",
  summary: "Stammdaten und Einstellungen der Gemeinde",
  settings: "Gemeindeeinstellungen",
  parish: "Gemeindename",
  reminder: "Stunden bis zur Diensterinnerung",
  answerRetention: "Anmeldeantworten löschen nach (Tage)",
  answerRetentionHint:
    "So viele Tage nach dem Ende eines Angebots löscht die Anwendung nachts die Antworten auf seine Formularfelder. Eine kürzere Frist gilt auch für frühere Angebote. Das lässt sich nicht rückgängig machen.",
  imprint: "Adresse des Impressums",
  privacy: "Adresse der Datenschutzerklärung",
  publicLinksHint:
    "Beide Links stehen unter allen öffentlichen Seiten, auch beim Kontaktformular und bei Anmeldungen ohne Konto. Meist sind es Seiten auf der Website der Gemeinde.",
  campuses: "Standorte",
  statuses: "Personenstatus",
  rooms: "Orte und Räume",
  room: "Raum",
  address: "Adresse",
  eventGroups: "Eventgruppen",
  eventGroupColor: "Kalenderfarbe",
  automaticColor: "Automatisch wählen",
  eventGroupColors: {
    GREEN: "Grün",
    BLUE: "Blau",
    PURPLE: "Violett",
    ORANGE: "Orange",
    TEAL: "Türkis",
    PINK: "Pink",
    RED: "Rot",
    OCHRE: "Ocker",
    INDIGO: "Indigo",
  },
  categories: "Dienstkategorien",
  category: "Dienstkategorie",
  services: "Dienste",
  team: "Zugehöriges Team",
  wikiPage: "Anleitung im Wiki",
  noWikiPage: "Keine Anleitung",
  audit: "Audit-Log",
  entity: "Objekt",
  operation: "Änderung",
  actor: "Akteur",
  show: "Anzeigen",
  general: "Allgemein",
  areas: "Einstellungsbereiche",
  eventTypes: "Veranstaltungstypen",
  needsAttention: "Bitte prüfen",
  goTo: "Zu {area}",
  noVenue: "Kein Ort am Standort",
  mailFailures:
    "E-Mails mit endgültigem Versandfehler in den letzten 24 Stunden: {count}",
  description: "Beschreibung",
  serviceRight:
    "Zum Anlegen von Diensten brauchst du das globale Recht „Dienstkatalog verwalten“.",
  eventGroupList: {
    search: "Eventgruppe oder Standort suchen",
    noMatch: "Keine passenden Eventgruppen gefunden.",
    noneVisible: "Für dich sind keine Eventgruppen sichtbar.",
  },
  eventGroupPage: {
    unavailable: "Diese Eventgruppe ist nicht verfügbar.",
    calendar: "Im Kalender ansehen",
    plan: "Dienstplan ansehen",
    upcoming: "Termine der nächsten vier Wochen",
    noEvents: "Für dich sind in diesem Zeitraum keine Termine sichtbar.",
  },
  eventType: {
    summary:
      "Lege Zusatzinfos, Einträge, Ablaufplan-Vorlage und Standardbausteine für einen Veranstaltungstyp fest.",
    forbidden:
      "Für die Verwaltung der Veranstaltungstypen fehlt die Berechtigung.",
    type: "Veranstaltungstyp",
    new: "Neuer Veranstaltungstyp",
    names: "Bezeichnungen",
    name: "Typname",
    useEntries: "Eintragsliste verwenden",
    entryLabel: "Bezeichnung für die Eintragsliste",
    entries: "Einträge",
    eventFields: "Zusatzinfos der Veranstaltung",
    entryFields: "Felder pro Eintrag",
    agendaTemplate: "Ablaufplan-Vorlage",
    addTemplatePoint: "Vorlagenpunkt hinzufügen",
    blocks: "Standardbausteine",
    addBlock: "Standardbaustein hinzufügen",
    save: "Typ speichern",
  },
  about: {
    allgemein: "Name der Gemeinde und Erinnerungen an Dienstanfragen.",
    standorte:
      "Kirchorte oder Gemeindeteile. Eventgruppen, Orte und Personen gehören zu einem Standort.",
    orte: "Räume und Adressen, an denen Termine stattfinden.",
    eventgruppen:
      "Bündeln Termine. Standort, Kalenderfarbe und Tauschregel gelten für alle Events der Gruppe.",
    dienstkategorien: "Ordnen Dienste im Dienstplan, etwa Musik oder Technik.",
    dienste: "Aufgaben im Dienstplan, jeweils mit Kategorie und Team.",
    benutzergruppen:
      "Geben ihren Mitgliedern Rechte in der Anwendung. Welche das sind, legst du unter Rollen und Rechte fest.",
    gruppentypen: "Arten von Gruppen und die Rollen ihrer Mitglieder.",
    personenstatus: "Kennzeichnungen für Personen in der Gemeindekartei.",
    kennzahlen:
      "Zahlen, die zu Veranstaltungen eingetragen und in den Auswertungen zusammengezählt werden.",
    kontakt:
      "Formular für Gäste ohne Konto und wer sich um welches Anliegen kümmert.",
    einbettung:
      "Zeigt veröffentlichte Termine, Angebote und Gruppen auf deiner eigenen Website.",
    bildschirme: "Zeigen im Foyer, was in der Gemeinde ansteht.",
    routinen:
      "E-Mails und Aufgaben, die bei einem Statuswechsel von selbst entstehen.",
    newsletter: "Neuigkeiten für alle, die sie abonniert haben.",
    audit: "Die letzten 200 Änderungen an Daten der Gemeinde.",
  } satisfies Record<AdminAreaKey, string>,
  warn: {
    mail: "{count} E-Mails konnten in den letzten 24 Stunden nicht zugestellt werden. Prüfe die Adressen unter Nachrichten.",
    campus:
      "Es gibt noch keinen aktiven Standort. Eventgruppen und Orte brauchen einen Standort.",
    venue:
      "Es gibt noch keinen Ort. Termine brauchen einen Ort, an dem sie stattfinden.",
    eventGroup:
      "Es gibt noch keine Eventgruppe. Events lassen sich erst mit einer Eventgruppe anlegen.",
    eventGroupVenue:
      "Für {campuses} gibt es noch keinen Ort. Events dieser Eventgruppen können noch nicht geplant werden.",
    category:
      "Es gibt noch keine aktive Dienstkategorie. Dienste brauchen eine Kategorie.",
    team: "Es gibt noch kein sichtbares, nicht archiviertes Team. Dienste brauchen ein zugehöriges Team.",
    service:
      "Es gibt noch keinen Dienst. Ohne Dienste lässt sich kein Dienstbedarf festlegen.",
    teamType:
      "Es gibt keinen Gruppentyp der Kategorie Team. Teams für Dienste brauchen einen solchen Typ.",
  },
};

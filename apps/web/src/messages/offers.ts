export const offers = {
  title: "Angebote",
  summary: "Anmeldung für Freizeiten, Kurse und ähnliche Gruppen einrichten",
  forbidden: "Für die Angebote fehlt die Berechtigung.",
  empty: "Es gibt noch keine Angebote.",
  noType:
    "Zum Anlegen fehlt ein Gruppentyp der Kategorie Angebot. Du legst ihn unter Verwaltung → Gruppentypen und Rollen an.",
  add: "Angebot anlegen",
  unavailable: "Dieses Angebot gibt es nicht oder du hast keinen Zugriff.",
  overview: "Übersicht",
  period: "Zeitraum",
  taken: "Belegte Plätze",
  takenOf: "{taken} von {capacity}",
  overbooked: "Es sind mehr Plätze belegt als vorhanden.",
  asOf: "Stand der Mitglieder: {day}",
  noMembers: "Noch niemand eingetragen.",
  addMember: "{role} hinzufügen",
  membersForbidden:
    "Zum Anzeigen der Mitglieder fehlt das Recht, diese Gruppe zu sehen.",
  notConfigured: "Die Anmeldung ist noch nicht eingerichtet.",
  setUp: "Anmeldung einrichten",
  setUpLabel: "Anmeldung für {name} einrichten",
  editLabel: "Anmeldung für {name} bearbeiten",
  fields: {
    title: "Formularfelder",
    summary:
      "Diese Angaben fragt die Anmeldung zusätzlich ab. Einige Zeit nach dem Ende des Angebots werden die Antworten automatisch gelöscht.",
    empty: "Es werden keine zusätzlichen Angaben abgefragt.",
    edit: "Felder bearbeiten",
    editor: "Zusätzliche Felder",
    standard: {
      title: "Immer abgefragt",
      hint: "Diese Angaben sind schon im Formular. Lege dafür keine eigenen Felder an.",
      name: "Vorname und Nachname",
      nameRule: "Pflicht für Kontaktperson und alle Teilnehmenden",
      emailRule:
        "Nur Kontaktperson: Pflicht auf der öffentlichen Seite, freiwillig bei Anmeldung durch das Büro",
      phone: "Telefon",
      phoneRule: "Nur Kontaktperson, freiwillig",
      birthDateRule: "Pflicht für alle Teilnehmenden, wegen der Altersgrenze",
      noBirthDate:
        "Wird nicht abgefragt, weil das Angebot keine Altersgrenze hat",
      roleRule: "Pflicht für alle Teilnehmenden",
      recorded:
        "Ist jemand schon unter „Personen“ erfasst, kommen Name, Kontaktdaten und Geburtsdatum von dort.",
    },
    level: "Antworten sichtbar ab",
    levelHint:
      "Antworten sieht nur, wer Anmeldungen mindestens mit dieser Sicherheitsstufe sehen darf. Wähle für Allergien und andere Gesundheitsangaben Leiterdetails.",
  },
  registrations: {
    title: "Anmeldungen",
    empty: "Es gibt noch keine Anmeldungen.",
    free: "Freie Plätze: {count}",
    register: "Person anmelden",
    contact: "Kontaktperson",
    contactHint:
      "Zur Auswahl stehen danach diese Person und ihre Kinder. Sie bekommt später die E-Mails zur Anmeldung.",
    allRegistered:
      "Diese Person und ihre Kinder sind bereits angemeldet, soweit du sie sehen darfst.",
    registered: {
      confirmed: "Angemeldet. Der Platz ist bestätigt.",
      waiting:
        "Angemeldet. Es sind nicht genug Plätze frei, die Anmeldung steht auf der Warteliste.",
    },
    export: "CSV exportieren",
    file: "Anmeldungen {name}.csv",
    write: "E-Mail schreiben",
    writeLabel: "E-Mail an die Anmeldenden: {state}",
    together: "Gemeinsam angemeldet",
    submitted: "Angemeldet am {day} von {name}",
    approve: "Freigeben",
    approveLabel: "Anmeldung freigeben: {names}",
    prioritize: "Vorziehen",
    prioritizeLabel: "Auf der Warteliste vorziehen: {names}",
    reject: "Ablehnen",
    rejectLabel: "Anmeldung ablehnen: {names}",
    cancel: "Zurückziehen",
    cancelLabel: "Anmeldung zurückziehen: {names}",
    confirmReject: "Anmeldung ablehnen?",
    rejectConsequence:
      "Die Anmeldung von {names} wird abgelehnt. Die Person, die angemeldet hat, bekommt eine E-Mail.",
    delete: "Löschen",
    deleteLabel: "Anmeldung endgültig löschen: {names}",
    confirmDelete: "Anmeldung endgültig löschen?",
    deleteConsequence:
      "Die Anmeldung von {names} wird mit allen Antworten gelöscht. Ein belegter Platz wird bis zum Ende des Angebots wieder frei. Die Mitgliedschaft in der Gruppe bleibt erfasst. Von Gästen ohne weitere Anmeldung bleiben nur der Vorname und der erste Buchstabe des Nachnamens. Das lässt sich nicht rückgängig machen.",
    deleted: "Die Anmeldung ist gelöscht.",
    confirmCancel: "Anmeldung zurückziehen?",
    cancelConsequence:
      "{names} nimmt dann nicht teil. Ein frei gewordener Platz geht an die Warteliste. Eine E-Mail an die Anmeldenden wird nicht verschickt.",
    confirmed: "Freigegeben. Der Platz ist bestätigt.",
    waiting:
      "Freigegeben. Es sind nicht genug Plätze frei, die Anmeldung steht auf der Warteliste.",
    prioritized: "Die Anmeldung steht jetzt vorn auf der Warteliste.",
    rejected: "Die Anmeldung ist abgelehnt.",
    cancelled: "Die Anmeldung ist zurückgezogen.",
    left: "Ausgetreten",
    sections: {
      REQUESTED: "Wartet auf Freigabe",
      WAITLISTED: "Warteliste",
      CONFIRMED: "Bestätigt",
      ended: "Abgelehnt oder zurückgezogen",
    },
  },
  publication: {
    title: "Öffentliche Seite",
    published:
      "Das Angebot ist veröffentlicht. Alle können es sehen und sich anmelden, auch ohne Konto.",
    unpublished:
      "Das Angebot ist nicht veröffentlicht. Nur Mitglieder mit dem Recht zum Anmelden sehen es.",
    needsActive:
      "Veröffentlichen lässt sich das Angebot, sobald die Gruppe aktiv ist.",
    hidden:
      "Das Angebot ist veröffentlicht, zurzeit aber nicht öffentlich sichtbar. Die Gruppe ist nicht aktiv oder das Angebot ist zu Ende.",
    publish: "Veröffentlichen",
    withdraw: "Zurückziehen",
    confirmPublish: "Angebot veröffentlichen?",
    publishConsequence:
      "Alle können {name} dann ohne Konto sehen, mit Beschreibung und freien Plätzen, und sich anmelden.",
    confirmWithdraw: "Angebot zurückziehen?",
    withdrawConsequence:
      "Der öffentliche Link zu {name} funktioniert dann nicht mehr. Vorhandene Anmeldungen bleiben bestehen.",
    open: "Öffentliche Seite öffnen",
    copy: "Link kopieren",
    copied: "Der Link ist kopiert.",
    link: "Link zum Kopieren",
  },
  public: {
    title: "Unsere Angebote",
    all: "Alle Angebote",
    empty: "Zurzeit gibt es keine Angebote.",
    register: "Mit Konto anmelden",
  },
  description: "Beschreibung",
  descriptionHint: "Der Text steht auf der öffentlichen Seite des Angebots.",
  startsOn: "Beginn",
  endsOn: "Ende",
  deadline: "Anmeldung bis",
  capacity: "Plätze",
  occupyingRoles: "Rollen, die einen Platz belegen",
  occupyingRolesHint: "Mitarbeitende belegen in der Regel keinen Platz.",
  chooseRole: "Wähle mindestens eine Rolle, die einen Platz belegt.",
  approval: "Freigabe",
  AUTOMATIC: "Automatisch, solange Plätze frei sind",
  MANUAL: "Manuell durch die Leitung",
  strictOrder: "Strikte Reihenfolge auf der Warteliste",
  strictOrderHint:
    "Geschwister rücken immer gemeinsam nach. Ohne strikte Reihenfolge dürfen einzelne Anmeldungen vorbeiziehen, solange für die Geschwister nicht genug Plätze frei sind.",
  minAge: "Mindestalter",
  maxAge: "Höchstalter",
  ageHint: "Es zählt das Alter am ersten Tag. Leer bedeutet ohne Grenze.",
};

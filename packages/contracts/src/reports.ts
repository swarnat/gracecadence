import { z } from "zod";
import { factUnit } from "./event-data.js";
import { id, name } from "./scalars.js";

/**
 * Where the numbers come from. Events of a month (`FLOW`) add up over
 * several months; a `STOCK` is counted on the last day of a month.
 */
export const metricSources = {
  services: "FLOW",
  registrations: "FLOW",
  membershipChanges: "FLOW",
  members: "STOCK",
  people: "STOCK",
} as const;
export type MetricSourceKey = keyof typeof metricSources;
export type MetricBasis = (typeof metricSources)[MetricSourceKey];

/** Groups of numbers in the order the reports show them. */
export const reportSections = [
  "EVENTS",
  "SERVICES",
  "REGISTRATIONS",
  "MEMBERS",
  "PEOPLE",
] as const;
/** Headings of the groups, on the page and in the printed report. */
export const reportSectionLabels = {
  EVENTS: "Veranstaltungen",
  SERVICES: "Dienste",
  REGISTRATIONS: "Anmeldungen",
  MEMBERS: "Mitglieder der Gruppen",
  PEOPLE: "Personen",
} as const satisfies Record<(typeof reportSections)[number], string>;
/** What readers must know about all numbers. */
export const reportHints = {
  provisionalHint:
    "Vorläufige Zahlen ändern sich noch, zum Beispiel durch Nachträge. Ein Monat ist abgeschlossen, wenn auch der folgende vorbei ist. Danach bleiben die Zahlen gleich, auch wenn jemand gelöscht wird.",
  unknownHint:
    "Ein Strich bedeutet, dass die Zahl nicht bekannt ist. Personen und Mitglieder werden erst seit Einführung der Auswertungen am Monatsende gezählt.",
  noAttendance:
    "Wer an Treffen tatsächlich teilnimmt, wird nicht erfasst und steht deshalb nicht in der Auswertung.",
} as const;
export const sectionOfSource = {
  services: "SERVICES",
  registrations: "REGISTRATIONS",
  members: "MEMBERS",
  membershipChanges: "MEMBERS",
  people: "PEOPLE",
} as const satisfies Record<MetricSourceKey, (typeof reportSections)[number]>;

/**
 * Numbers that somebody enters for past events and offers. They name no
 * people, so they are always counted anew and take later corrections.
 */
export const factRules = {
  events:
    "Summe der Zahlen, die unter Zusatzinfos für Veranstaltungen eingetragen sind, die in diesem Monat begonnen haben. Fehlende Angaben zählen nicht als 0. Der Durchschnitt teilt nur durch Veranstaltungen mit Angabe.",
  offers:
    "Summe der Zahl der Teilnehmenden, die auf den Seiten der Angebote eingetragen ist, die in diesem Monat begonnen haben. Fehlende Angaben zählen nicht als 0.",
} as const;
export const offerAttendanceLabel = "Teilnehmende an Angeboten";

/** What the parts of a number stand for. */
export type MetricSplit = "EVENT_GROUP" | "GROUP_TYPE" | "STATUS";

type Metric = {
  label: string;
  /** Exactly what counts; shown next to the number. */
  rule: string;
  source: MetricSourceKey;
  split?: MetricSplit;
};

/**
 * Every number of the reports with its one counting rule. The handbook
 * repeats the rules in pages/auswertungen.md; a test compares them.
 */
export const metrics = {
  servicesNeeded: {
    label: "Benötigte Dienste",
    rule: "Jede Position, die für ein Event in diesem Monat gebraucht wird. Aufgehobene Positionen zählen nicht.",
    source: "services",
    split: "EVENT_GROUP",
  },
  servicesFilled: {
    label: "Besetzte Dienste",
    rule: "Positionen mit Zusage, auch wenn ein Tausch läuft oder die Zusage nach einer Verlegung noch einmal bestätigt werden soll.",
    source: "services",
    split: "EVENT_GROUP",
  },
  servicesRequested: {
    label: "Angefragte Dienste",
    rule: "Positionen, bei denen eine Person angefragt ist und noch nicht geantwortet hat.",
    source: "services",
    split: "EVENT_GROUP",
  },
  servicesOpen: {
    label: "Offene Dienste",
    rule: "Alle übrigen Positionen. Besetzte, angefragte und offene Dienste ergeben zusammen die benötigten.",
    source: "services",
    split: "EVENT_GROUP",
  },
  registrationsReceived: {
    label: "Eingegangene Anmeldungen",
    rule: "Jede in diesem Monat angemeldete Person, auch wenn sie sich wieder abgemeldet hat. Gäste zählen erst, wenn sie den Link in der E-Mail bestätigt haben.",
    source: "registrations",
  },
  registrationsConfirmed: {
    label: "Bestätigte Anmeldungen",
    rule: "Bestätigte Anmeldungen mit Platz für Angebote, die in diesem Monat beginnen.",
    source: "registrations",
  },
  registrationsStaff: {
    label: "Bestätigte Anmeldungen ohne Platz",
    rule: "Bestätigte Anmeldungen in Rollen, die keinen Platz belegen, zum Beispiel Mitarbeitende, für Angebote, die in diesem Monat beginnen.",
    source: "registrations",
  },
  registrationsWaiting: {
    label: "Warteliste",
    rule: "Anmeldungen, die für Angebote mit Beginn in diesem Monat auf der Warteliste stehen.",
    source: "registrations",
  },
  members: {
    label: "Mitglieder",
    rule: "Personen mit einer aktiven Mitgliedschaft in einer aktiven Gruppe am letzten Tag des Monats. Je Gruppentyp und Standort zählt jede Person einmal. Benutzergruppen zählen nicht.",
    source: "members",
    split: "GROUP_TYPE",
  },
  membersJoined: {
    label: "Eintritte",
    rule: "Aktive Mitgliedschaften, die in diesem Monat beginnen. Ein Wechsel der Rolle in derselben Gruppe ist kein Eintritt.",
    source: "membershipChanges",
    split: "GROUP_TYPE",
  },
  membersLeft: {
    label: "Austritte",
    rule: "Aktive Mitgliedschaften, deren letzter Tag in diesem Monat liegt. Ein Wechsel der Rolle in derselben Gruppe ist kein Austritt.",
    source: "membershipChanges",
    split: "GROUP_TYPE",
  },
  people: {
    label: "Personen",
    rule: "Alle erfassten Personen am letzten Tag des Monats, aufgeteilt nach Status. Archivierte und zusammengeführte Personen zählen nicht.",
    source: "people",
    split: "STATUS",
  },
} as const satisfies Record<string, Metric>;
export type MetricKey = keyof typeof metrics;
/** The numbers one source has to deliver. */
export type MetricsOf<Source extends MetricSourceKey> = {
  [Key in MetricKey]: (typeof metrics)[Key]["source"] extends Source
    ? Key
    : never;
}[MetricKey];

/** A calendar month such as `2027-02`. */
export const month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/);
/** The longest period of one report. */
export const maxReportMonths = 12;

const monthNumber = (value: string) =>
  Number(value.slice(0, 4)) * 12 + Number(value.slice(5));

/** Whole months, both included, for one campus or all that one may see. */
export const reportFilter = z
  .object({ from: month, to: month, campusId: id.optional() })
  .refine(({ from, to }) => from <= to, {
    error: "Der letzte Monat muss auf den ersten folgen.",
    path: ["to"],
  })
  .refine(
    ({ from, to }) => monthNumber(to) - monthNumber(from) < maxReportMonths,
    {
      error: `Wähle höchstens ${maxReportMonths} Monate.`,
      path: ["to"],
    },
  );

const value = z.number().nullable();
export const reportMetric = z.object({
  key: z.string(),
  section: z.enum(reportSections),
  label: name,
  rule: z.string(),
  unit: factUnit,
  /** Whether the number still changes, because no month is closed yet. */
  provisional: z.boolean(),
  /** Null when nobody knows the number. */
  total: value,
  /** The mean of the recorded numbers, for numbers entered by hand. */
  average: value,
  /** For how many of the expected events or offers a number was entered. */
  recorded: z
    .object({ count: z.number().int(), expected: z.number().int() })
    .nullable(),
  /** The same months one year earlier. */
  previous: value,
  /** One number per month of the report. */
  months: value.array(),
  /** One number per column of `campuses`. */
  campuses: value.array(),
  parts: z.object({ name: z.string(), value: z.number() }).array(),
});
export const report = z.object({
  months: month.array(),
  /** The campuses somebody may see; null stands for records without one. */
  campuses: z.object({ id: id.nullable(), name }).array(),
  metrics: reportMetric.array(),
});

/**
 * Lists of what was used in a period, one row per record. They hold no people
 * and are counted anew each time. The handbook repeats the rules.
 */
export const usageLists = {
  songs: {
    label: "Lieder",
    columns: ["Titel", "Autor", "SongSelect"],
    unit: "Einsätze",
    rule: "Wie oft ein Lied im Ablaufplan einer Veranstaltung stand, die in diesem Monat begonnen hat. Je Veranstaltung zählt es einmal.",
  },
  resources: {
    label: "Räume und Ressourcen",
    columns: ["Name", "Art", "Standort"],
    unit: "Stunden",
    rule: "Stunden der bestätigten Buchungen in diesem Monat, auch der noch kommenden. Eine Buchung über das Monatsende hinaus zählt in jedem Monat anteilig.",
  },
} as const;
export type UsageListKey = keyof typeof usageLists;
export const usageListKey = z.enum([
  "songs",
  "resources",
]) satisfies z.ZodType<UsageListKey>;

export const usageList = z.object({
  key: usageListKey,
  label: name,
  rule: z.string(),
  unit: z.string(),
  columns: z.string().array(),
  rows: z
    .object({
      id,
      /** One text per column; the first one is the name. */
      texts: z.string().array(),
      /** One number per month of the report. */
      months: z.number().array(),
      total: z.number(),
    })
    .array(),
});
export const usageReport = z.object({
  months: month.array(),
  /** Lists of switched off areas are missing. */
  lists: usageList.array(),
});

const filter = { filter: reportFilter };
/**
 * The numbers of some months per campus. Needs `report.read` for a campus;
 * records without a campus need the global right. Errors: `forbidden`
 * without the right for the campus, `invalid` for a period that is too long.
 * Reads only.
 */
export const reportsGetQuery = z.object({
  name: z.literal("reports.get.v1"),
  ...filter,
});
/** The same numbers with their rules as CSV. Rights and errors as above. */
export const reportsExportCsvQuery = z.object({
  name: z.literal("reports.export-csv.v1"),
  ...filter,
});
/**
 * The same numbers with the lists of songs and resources as a PDF for
 * printing. Rights and errors as above.
 */
export const reportsExportPdfQuery = z.object({
  name: z.literal("reports.export-pdf.v1"),
  ...filter,
});

/**
 * What was used in some months, the most used first. Rights and errors as for
 * the numbers. Names neither the purpose of a booking nor people.
 */
export const reportsGetUsageQuery = z.object({
  name: z.literal("reports.get-usage.v1"),
  ...filter,
});
/** One of the lists as CSV; `not_found` if its area is switched off. */
export const reportsExportUsageCsvQuery = z.object({
  name: z.literal("reports.export-usage-csv.v1"),
  list: usageListKey,
  ...filter,
});

export type UsageList = z.infer<typeof usageList>;
export type UsageReport = z.infer<typeof usageReport>;
export type ReportsGetUsageQuery = z.infer<typeof reportsGetUsageQuery>;
export type ReportsExportUsageCsvQuery = z.infer<
  typeof reportsExportUsageCsvQuery
>;
export type ReportFilter = z.infer<typeof reportFilter>;
export type ReportMetric = z.infer<typeof reportMetric>;
export type Report = z.infer<typeof report>;
export type ReportsGetQuery = z.infer<typeof reportsGetQuery>;
export type ReportsExportPdfQuery = z.infer<typeof reportsExportPdfQuery>;
export type ReportsExportCsvQuery = z.infer<typeof reportsExportCsvQuery>;

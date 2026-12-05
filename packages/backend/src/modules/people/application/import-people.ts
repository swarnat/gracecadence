import {
  importPeopleCommand,
  personFields,
  personInput,
  type ImportPeopleCommand,
  type PersonField,
  type PersonImportPreview,
  type PersonInput,
  type PreviewPeopleImportQuery,
} from "@gemeinde/contracts/people";
import { UseCaseError } from "@gemeinde/foundation";
import {
  assert,
  assertWrite,
  createPersonRecord,
  type Actor,
  type PersonTransaction,
} from "./people.js";

type ImportInput = PreviewPeopleImportQuery["input"];
export interface ImportPreviewPort {
  parse(csv: string): string[][];
  existingNames(): Promise<
    { firstName: string; lastName: string; email: string | null }[]
  >;
}

async function preview(
  input: ImportInput,
  port: ImportPreviewPort,
): Promise<PersonImportPreview> {
  let grid: string[][];
  try {
    grid = port.parse(input.csv);
  } catch {
    throw new UseCaseError(
      "invalid",
      "Die CSV-Datei hat ein ungültiges Format.",
    );
  }
  const fields = Object.keys(personFields) as PersonField[];
  const { mapping } = input;
  const [headers, ...lines] = grid;
  if (
    !headers ||
    new Set(headers).size !== headers.length ||
    lines.length > 1000
  )
    throw new UseCaseError(
      "invalid",
      "Erwartet werden eindeutige Spalten und höchstens 1.000 Datenzeilen.",
    );
  const mapped = lines.map((line, index) => {
    const raw = Object.fromEntries(
      fields.flatMap((field) => {
        const column = headers.indexOf(mapping[field] ?? field);
        if (column < 0 || !line[column]) return [];
        const value = line[column];
        return [
          [
            field,
            field === "phone" && /^'[+-][\d ()/.-]+$/.test(value)
              ? value.slice(1)
              : value,
          ],
        ];
      }),
    );
    const result = personInput.safeParse(raw);
    return {
      row: index + 1,
      values: result.success ? result.data : raw,
      valid: result.success,
      duplicates: [] as string[],
    };
  });
  const people = await port.existingNames();
  const key = (given?: string, family?: string) =>
    ((given ?? "") + "\n" + (family ?? "")).normalize("NFKC").toLowerCase();
  const existingNames = new Set(
    people.map((person) => key(person.firstName, person.lastName)),
  );
  const existingEmails = new Set(
    people.map((person) => person.email?.toLowerCase()),
  );
  const counts = new Map<string, number>();
  const keys = ({ firstName, lastName, email }: Partial<PersonInput>) => [
    ...(firstName && lastName ? ["name:" + key(firstName, lastName)] : []),
    ...(email ? ["email:" + email.toLowerCase()] : []),
  ];
  for (const row of mapped)
    for (const name of keys(row.values))
      counts.set(name, (counts.get(name) ?? 0) + 1);
  for (const row of mapped) {
    if (existingNames.has(key(row.values.firstName, row.values.lastName)))
      row.duplicates.push("Name in Personenkartei");
    if (row.values.email && existingEmails.has(row.values.email.toLowerCase()))
      row.duplicates.push("E-Mail in Personenkartei");
    if (keys(row.values).some((name) => (counts.get(name) ?? 0) > 1))
      row.duplicates.push("Mehrfach in CSV-Datei");
  }
  return { headers, rows: mapped };
}

export function previewPeopleImport(
  query: PreviewPeopleImportQuery,
  actor: Actor,
  port: ImportPreviewPort,
) {
  assert(actor, "person.import");
  assert(actor, "person.read", {}, 5);
  return preview(query.input, port);
}

export async function importPeople<View>(
  command: ImportPeopleCommand,
  actor: Actor,
  port: {
    inTransaction<T>(
      work: (tx: PersonTransaction<View> & ImportPreviewPort) => Promise<T>,
    ): Promise<T>;
  },
) {
  assertWrite(actor);
  assert(actor, "person.import");
  assert(actor, "person.edit", {}, 5);
  const parsed = importPeopleCommand.safeParse(command);
  if (!parsed.success)
    throw new UseCaseError(
      "invalid",
      parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
    );
  const { input } = parsed.data;
  return port.inTransaction(async (tx) => {
    assert(actor, "person.read", {}, 5);
    const { rows } = await preview(input, tx);
    const selected = new Set(input.rows);
    const chosen = rows.filter((row) => selected.has(row.row));
    if (chosen.length !== selected.size || chosen.some((row) => !row.valid))
      throw new UseCaseError(
        "invalid",
        "Die Auswahl enthält ungültige Zeilen.",
      );
    for (const row of chosen)
      await createPersonRecord(tx, actor, personInput.parse(row.values));
    return { count: chosen.length };
  });
}

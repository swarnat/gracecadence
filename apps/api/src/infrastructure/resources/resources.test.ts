import { Prisma } from "@prisma/client";
import type { AccountActor } from "@gemeinde/contracts/accounts";
import { UseCaseError } from "@gemeinde/foundation";
import { expect, it, vi } from "vitest";
import { createResources } from "./resources";

const actor: AccountActor = {
  accountId: "account",
  personId: "person",
  sessionId: "session",
  name: "Freigabe",
  rights: [],
  simulation: false,
  totpEnabled: false,
};

function postgresError(code: string, message: string) {
  return new Prisma.PrismaClientUnknownRequestError(
    `Error occurred during query execution:
ConnectorError(ConnectorError { user_facing_error: None, kind: QueryError(PostgresError { code: "${code}", message: "${message}", severity: "ERROR" }), transient: false })`,
    { clientVersion: "6.19.3" },
  );
}

function rawQueryError(code: string, message: string) {
  return new Prisma.PrismaClientKnownRequestError(
    `Raw query failed. Code: \`${code}\`. Message: \`${message}\``,
    { code: "P2010", clientVersion: "6.19.3", meta: { code, message } },
  );
}

function decision(input: {
  status: "CONFIRMED" | "REJECTED";
  reason?: string;
}) {
  return { name: "resources.decide.v1", bookingId: "booking", input } as const;
}

function adapter() {
  const writeOwned = vi.fn<() => Promise<never>>();
  const resources = createResources(
    { readOwned: vi.fn(), writeOwned },
    {
      verify: () => vi.fn(),
      can: vi.fn(),
      canEditEvent: vi.fn(),
      notify: vi.fn(),
    },
  );
  return { resources, writeOwned };
}

it.each<{ sqlstate: string; error: unknown }>([
  {
    sqlstate: "40P01",
    error: postgresError("40P01", "deadlock detected"),
  },
  {
    sqlstate: "40001",
    error: rawQueryError("40001", "could not serialize access"),
  },
])(
  "prüft die Buchung nach $sqlstate in einer neuen Transaktion",
  async ({ error }) => {
    const { resources, writeOwned } = adapter();
    const conflict = new UseCaseError(
      "conflict",
      "Die Ressource ist in diesem Zeitraum bereits belegt.",
    );
    writeOwned.mockRejectedValueOnce(error).mockRejectedValueOnce(conflict);

    await expect(
      resources.decide(actor, decision({ status: "CONFIRMED" })),
    ).rejects.toBe(conflict);
    expect(writeOwned).toHaveBeenCalledTimes(2);
  },
);

it("begrenzt die Wiederholung der Freigabe auf eine neue Transaktion", async () => {
  const { resources, writeOwned } = adapter();
  const error = postgresError("40P01", "deadlock detected");
  writeOwned.mockRejectedValue(error);

  await expect(
    resources.decide(actor, decision({ status: "CONFIRMED" })),
  ).rejects.toBe(error);
  expect(writeOwned).toHaveBeenCalledTimes(2);
});

it.each([
  postgresError("23514", "violates check constraint"),
  postgresError("XX000", "unrelated detail 40P01"),
  rawQueryError("23514", "violates check constraint"),
  new Error('PostgresError { code: "40P01", message: "deadlock detected" }'),
])("reicht andere Fehler einer Freigabe unverändert weiter", async (error) => {
  const { resources, writeOwned } = adapter();
  writeOwned.mockRejectedValue(error);

  await expect(
    resources.decide(actor, decision({ status: "CONFIRMED" })),
  ).rejects.toBe(error);
  expect(writeOwned).toHaveBeenCalledTimes(1);
});

it("wiederholt keine Ablehnung bei derselben Prisma-Fehlerform", async () => {
  const { resources, writeOwned } = adapter();
  const error = postgresError("40P01", "deadlock detected");
  writeOwned.mockRejectedValue(error);

  await expect(
    resources.decide(actor, decision({ status: "REJECTED", reason: "Belegt" })),
  ).rejects.toBe(error);
  expect(writeOwned).toHaveBeenCalledTimes(1);
});

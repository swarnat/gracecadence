import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  auditPolicy,
  auditSnapshot,
  sameRecord,
  type ModelAuditPolicy,
} from "./database-audit-policy";
import { isErasable } from "./database-model-owners";

const sensitiveName = /secret|token|hash|digest|password|encrypted/i;
const policies: Record<string, ModelAuditPolicy | undefined> = auditPolicy;

function scalarFields(model: (typeof Prisma.dmmf.datamodel.models)[number]) {
  return model.fields.filter((field) => field.kind !== "object");
}

describe("audit policy", () => {
  it("has exactly one entry per Prisma model", () => {
    const models = Prisma.dmmf.datamodel.models.map(({ name }) => name).sort();
    expect(Object.keys(auditPolicy).sort()).toEqual(models);
  });

  it("lets every record that needs a person be erased", () => {
    const kept = Prisma.dmmf.datamodel.models.filter(
      ({ name, fields }) =>
        !isErasable(name as Prisma.ModelName) &&
        fields.some(
          (field) =>
            field.isRequired &&
            !field.isList &&
            (field.type === "Person" || field.name === "personId"),
        ),
    );
    expect(kept.map(({ name }) => name)).toEqual([]);
  });

  it("classifies every Json, Bytes and credential-like field", () => {
    const unclassified: string[] = [];
    for (const model of Prisma.dmmf.datamodel.models) {
      const policy = policies[model.name] ?? {};
      if (policy.audited === false) continue;
      for (const field of scalarFields(model)) {
        const sensitive =
          field.type === "Json" ||
          field.type === "Bytes" ||
          sensitiveName.test(field.name);
        if (!sensitive) continue;
        const omitted = !!policy.select && !policy.select[field.name];
        const redacted = policy.redact?.includes(field.name) ?? false;
        const visible = policy.visible?.includes(field.name) ?? false;
        if (!omitted && !redacted && !visible)
          unclassified.push(model.name + "." + field.name);
      }
    }
    expect(unclassified).toEqual([]);
  });

  it("names only existing fields", () => {
    const unknown: string[] = [];
    for (const model of Prisma.dmmf.datamodel.models) {
      const policy = policies[model.name] ?? {};
      const fields = new Set(scalarFields(model).map(({ name }) => name));
      for (const name of [
        ...Object.keys(policy.select ?? {}),
        ...(policy.redact ?? []),
        ...(policy.visible ?? []),
      ])
        if (!fields.has(name)) unknown.push(model.name + "." + name);
    }
    expect(unknown).toEqual([]);
  });

  it("redacts protected fields and serialises BigInt values", () => {
    expect(
      auditSnapshot("UserAccount", {
        id: "a",
        email: "a@example.test",
        passwordHash: "hash",
        totpSecret: null,
        totpStep: 3n,
      }),
    ).toEqual({
      id: "a",
      email: "a@example.test",
      passwordHash: "[geschützt]",
      totpSecret: null,
      totpStep: "[geschützt]",
    });
    expect(auditSnapshot("Person")).toBe(Prisma.DbNull);
    expect(sameRecord({ id: "a", step: 1n }, { id: "a", step: 1n })).toBe(true);
    expect(sameRecord({ id: "a", step: 1n }, { id: "a", step: 2n })).toBe(
      false,
    );
  });
});

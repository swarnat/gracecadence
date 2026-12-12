import { keysOf, UseCaseError } from "@gemeinde/foundation";
import { ForbiddenException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  clientAddress,
  errorResponse,
  parseInput,
  useCaseErrorStatus,
} from "./http";

const address = (ip: string | undefined) => clientAddress({ ip });

describe("clientAddress", () => {
  it("übernimmt IPv4 unverändert", () => {
    expect(address("203.0.113.7")).toBe("203.0.113.7");
    expect(address("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });

  it("fasst IPv6-Adressen eines /64-Netzes zusammen", () => {
    expect(address("2001:db8:1:2:aaaa::1")).toBe("2001:db8:1:2::/64");
    expect(address("2001:0db8:0001:0002:ffff:1:2:3")).toBe("2001:db8:1:2::/64");
    expect(address("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(address("::1")).toBe("0:0:0:0::/64");
    expect(address("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
  });

  it("liefert ohne Adresse einen leeren Schlüssel", () => {
    expect(address(undefined)).toBe("");
  });
});

describe("error responses", () => {
  const codes = keysOf(useCaseErrorStatus);

  it("uses one JSON shape with code for every use case error", () => {
    const bodies = Object.fromEntries(
      codes.map((code) => [
        code,
        errorResponse(new UseCaseError(code, "Text " + code)),
      ]),
    );
    expect(bodies).toMatchInlineSnapshot(`
      {
        "conflict": {
          "body": {
            "code": "conflict",
            "error": "Conflict",
            "message": "Text conflict",
            "statusCode": 409,
          },
          "status": 409,
        },
        "forbidden": {
          "body": {
            "code": "forbidden",
            "error": "Forbidden",
            "message": "Text forbidden",
            "statusCode": 403,
          },
          "status": 403,
        },
        "gone": {
          "body": {
            "code": "gone",
            "error": "Gone",
            "message": "Text gone",
            "statusCode": 410,
          },
          "status": 410,
        },
        "invalid": {
          "body": {
            "code": "invalid",
            "error": "Bad Request",
            "message": "Text invalid",
            "statusCode": 400,
          },
          "status": 400,
        },
        "not_found": {
          "body": {
            "code": "not_found",
            "error": "Not Found",
            "message": "Text not_found",
            "statusCode": 404,
          },
          "status": 404,
        },
        "rate_limited": {
          "body": {
            "code": "rate_limited",
            "error": "Too Many Requests",
            "message": "Text rate_limited",
            "statusCode": 429,
          },
          "status": 429,
        },
        "too_large": {
          "body": {
            "code": "too_large",
            "error": "Payload Too Large",
            "message": "Text too_large",
            "statusCode": 413,
          },
          "status": 413,
        },
        "unauthorized": {
          "body": {
            "code": "unauthorized",
            "error": "Unauthorized",
            "message": "Text unauthorized",
            "statusCode": 401,
          },
          "status": 401,
        },
        "unsupported_media_type": {
          "body": {
            "code": "unsupported_media_type",
            "error": "Unsupported Media Type",
            "message": "Text unsupported_media_type",
            "statusCode": 415,
          },
          "status": 415,
        },
      }
    `);
  });

  it("includes the details of both validation paths", () => {
    const schema = z.object({ title: z.string().min(1, "Titel fehlt.") });
    let raised: unknown;
    try {
      parseInput(schema, { title: "" });
    } catch (error) {
      raised = error;
    }
    expect(errorResponse(raised).body).toMatchObject({
      code: "invalid",
      details: [{ path: "title", message: "Titel fehlt." }],
    });
    expect(
      errorResponse(
        UseCaseError.invalid("Titel fehlt.", [
          { path: "title", message: "Titel fehlt." },
        ]),
      ).body,
    ).toMatchObject({ message: "Titel fehlt.", details: [{ path: "title" }] });
  });

  it("maps Prisma, parser and unknown errors", () => {
    const prisma = (code: string) =>
      new Prisma.PrismaClientKnownRequestError("x", {
        code,
        clientVersion: "test",
      });
    expect(errorResponse(prisma("P2034")).status).toBe(409);
    expect(errorResponse(prisma("P2025")).status).toBe(404);
    expect(errorResponse(prisma("P9999")).status).toBe(500);
    const tooLarge = Object.assign(new Error("big"), { status: 413 });
    expect(errorResponse(tooLarge)).toEqual({
      status: 413,
      body: { message: "Die Anfrage ist zu groß." },
    });
    expect(errorResponse(new Error("boom")).status).toBe(500);
    expect(errorResponse(new ForbiddenException("Nein.")).body).toMatchObject({
      message: "Nein.",
      statusCode: 403,
    });
  });
});

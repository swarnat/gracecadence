import {
  applyDecorators,
  ArgumentsHost,
  BadRequestException,
  CallHandler,
  Catch,
  createParamDecorator,
  ExceptionFilter,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import {
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiSecurity,
} from "@nestjs/swagger";
type SchemaObject = Exclude<
  Extract<Parameters<typeof ApiBody>[0], { schema: unknown }>["schema"],
  { $ref: string }
>;
import type { Request, Response } from "express";
import { UseCaseError } from "@gemeinde/foundation";
import { Prisma } from "@prisma/client";
import { isIPv6 } from "node:net";
import { z } from "zod";
import type { Actor } from "./access";
import type { Permission, Target } from "@gemeinde/shared";

type Contract = {
  body?: z.ZodType;
  formFiles?: Record<string, boolean>;
  query?: z.ZodObject;
  params?: z.ZodObject;
  response?:
    | z.ZodType
    | "csv"
    | "event-stream"
    | "document-file"
    | "binary-file"
    | "calendar-file"
    | "pdf-file";
  code?: number;
  summary: string;
};

const jsonSchema = (schema: z.ZodType, input = false) => {
  const result = z.toJSONSchema(schema, {
    io: input ? "input" : "output",
    unrepresentable: "any",
    target: "draft-07",
  });
  delete result.$schema;
  return result;
};

const binary = { schema: { type: "string", format: "binary" } };
const text = { schema: { type: "string" } };
const responseContent = {
  "document-file": {
    "application/pdf": binary,
    "image/jpeg": binary,
    "image/png": binary,
  },
  "binary-file": { "application/octet-stream": binary },
  "calendar-file": { "text/calendar": text },
  "pdf-file": { "application/pdf": binary },
  csv: { "text/csv": text },
  "event-stream": { "text/event-stream": text },
};

const ROUTE = Symbol("route");
export const PUBLIC = Symbol("public");
export const REQUIREMENT = Symbol("requirement");
export const Public = () =>
  applyDecorators(SetMetadata(PUBLIC, true), ApiSecurity({}));
export const Require = (
  permission: Permission | readonly Permission[],
  scopeResolver: (request: AppRequest) => Target = () => ({}),
) => SetMetadata(REQUIREMENT, { permission, scopeResolver });

export function Contract(contract: Contract) {
  const { body, formFiles, response, summary, params, query, code } = contract;
  const bodySchema = body ? jsonSchema(body, true) : undefined;
  if (bodySchema && formFiles) {
    bodySchema.properties = {
      ...bodySchema.properties,
      ...Object.fromEntries(
        Object.keys(formFiles).map((field) => [
          field,
          { type: "string", format: "binary" },
        ]),
      ),
    };
    bodySchema.required = [
      ...(bodySchema.required ?? []),
      ...Object.keys(formFiles).filter((field) => formFiles[field]),
    ];
  }
  const queryProperties = query
    ? Object.entries(jsonSchema(query, true).properties ?? {})
    : [];
  const requiredQuery = query ? (jsonSchema(query, true).required ?? []) : [];
  return applyDecorators(
    SetMetadata(ROUTE, contract),
    ApiOperation({ summary }),
    ...Object.entries(params?.shape ?? {}).map(([name, schema]) =>
      ApiParam({
        name,
        schema: jsonSchema(schema as z.ZodType, true) as SchemaObject,
      }),
    ),
    ...queryProperties.map(([name, schema]) =>
      ApiQuery({
        name,
        required: requiredQuery.includes(name),
        schema: schema as object,
      }),
    ),
    ...(formFiles ? [ApiConsumes("multipart/form-data")] : []),
    ...(bodySchema ? [ApiBody({ schema: bodySchema as SchemaObject })] : []),
    ...(response
      ? [
          ApiResponse({
            status: code ?? 200,
            ...(typeof response === "string"
              ? { content: responseContent[response] }
              : { schema: jsonSchema(response) as SchemaObject }),
          }),
        ]
      : []),
  );
}

export type AppRequest = Request & {
  actor?: Actor;
  input?: { body: unknown; params: unknown; query: unknown };
};

function expandIpv6(address: string) {
  const [head = "", tail] = address.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const missing = tail === undefined ? 0 : 8 - left.length - right.length;
  return [...left, ...Array<string>(missing).fill("0"), ...right];
}

/**
 * Client address for rate limits. IPv6 clients usually control a whole /64,
 * so they share one key per /64 network.
 */
export function clientAddress(req: Pick<Request, "ip">) {
  const address = (req.ip ?? "").replace(/%.*$/, "");
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (mapped?.[1]) return mapped[1];
  if (isIPv6(address))
    return (
      expandIpv6(address.toLowerCase())
        .slice(0, 4)
        .map((part) => part.replace(/^0+(?=.)/, ""))
        .join(":") + "::/64"
    );
  return address;
}

/**
 * Content-Disposition for a download: a fixed ASCII fallback plus the
 * percent-encoded real name (RFC 6266/5987), so no file name reaches the
 * header unencoded.
 */
export function attachment(fileName: string, fallback: string) {
  const encoded = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (character) => "%" + character.charCodeAt(0).toString(16),
  );
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

export function sessionCookie(req: AppRequest, key: string) {
  const cookies: unknown = req.cookies;
  if (!cookies || typeof cookies !== "object" || !Object.hasOwn(cookies, key))
    return undefined;
  const value: unknown = Reflect.get(cookies, key);
  return typeof value === "string" ? value : undefined;
}

export const Current = createParamDecorator(
  (_, context: ExecutionContext) =>
    context.switchToHttp().getRequest<AppRequest>().actor,
);
export const Input = createParamDecorator(
  (key: "body" | "params" | "query", context: ExecutionContext) =>
    context.switchToHttp().getRequest<AppRequest>().input?.[key],
);

export function parseInput<T extends z.ZodType>(
  schema: T,
  data: unknown,
): z.output<T> {
  const result = schema.safeParse(data);
  if (!result.success)
    throw new BadRequestException({
      message: "Die Eingaben sind ungültig.",
      details: result.error.issues.map(({ path, message }) => ({
        path: path.join("."),
        message,
      })),
    });
  return result.data;
}

export function validate(contract: Contract, req: AppRequest) {
  req.input = {
    body:
      contract.body && !contract.formFiles
        ? parseInput(contract.body, req.body)
        : req.body,
    params: contract.params
      ? parseInput(contract.params, req.params)
      : req.params,
    query: contract.query ? parseInput(contract.query, req.query) : req.query,
  };
}

@Injectable()
export class HttpLogging implements NestInterceptor {
  private readonly logger = new Logger(HttpLogging.name);

  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<AppRequest>();
    const res = context.switchToHttp().getResponse<Response>();
    const start = Date.now();
    res.on("finish", () => {
      const route: unknown = req.route;
      const path =
        route && typeof route === "object" && "path" in route
          ? route.path
          : undefined;
      this.logger.log({
        method: req.method,
        route: path,
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    return next.handle();
  }
}

function useCaseErrorResponse(error: UseCaseError) {
  const statuses = {
    invalid: 400,
    unauthorized: 401,
    rate_limited: 429,
    forbidden: 403,
    not_found: 404,
    conflict: 409,
    gone: 410,
    too_large: 413,
  } as const;
  const labels = {
    invalid: "Bad Request",
    unauthorized: "Unauthorized",
    rate_limited: "Too Many Requests",
    forbidden: "Forbidden",
    not_found: "Not Found",
    conflict: "Conflict",
    gone: "Gone",
    too_large: "Payload Too Large",
  } as const;
  const status = statuses[error.code];
  const message =
    error.code === "rate_limited"
      ? error.message
      : {
          message: error.message,
          ...(error.message === labels[error.code]
            ? {}
            : { error: labels[error.code] }),
          statusCode: status,
          ...(error.code === "conflict" ? { code: error.code } : {}),
        };
  return { status, message };
}

@Catch()
export class Errors implements ExceptionFilter {
  private readonly logger = new Logger(Errors.name);

  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    let status = 500;
    let message: string | object = "Interner Serverfehler.";
    if (error instanceof HttpException) {
      status = error.getStatus();
      message = error.getResponse();
    } else if (error instanceof UseCaseError) {
      ({ status, message } = useCaseErrorResponse(error));
    } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (["P2002", "P2003", "P2034"].includes(error.code)) {
        status = 409;
        message = "Die Änderung steht mit vorhandenen Daten in Konflikt.";
      } else if (error.code === "P2025") {
        status = 404;
        message = "Eintrag nicht gefunden.";
      }
    } else if (
      error instanceof Error &&
      "status" in error &&
      typeof error.status === "number" &&
      [400, 413, 415].includes(error.status)
    ) {
      status = error.status;
      message =
        status === 413
          ? "Die Anfrage ist zu groß."
          : status === 415
            ? "Das Format der Anfrage wird nicht unterstützt."
            : "Die Eingaben sind ungültig.";
    }
    if (status === 500) {
      const stack =
        error instanceof Error
          ? error.stack
              ?.split("\n")
              .filter((line) => line.trimStart().startsWith("at "))
              .slice(0, 6)
          : undefined;
      this.logger.error({
        error: error instanceof Error ? error.name : "Unknown",
        stack,
      });
    }
    const payload = typeof message === "string" ? { message } : message;
    res.status(status).json({ error: { ...payload, status } });
  }
}

export function getContract(reflector: Reflector, context: ExecutionContext) {
  return reflector.get<Contract | undefined>(ROUTE, context.getHandler());
}

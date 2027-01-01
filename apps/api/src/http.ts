import type { Permission } from "@gemeinde/contracts/access";
import {
  applyDecorators,
  ArgumentsHost,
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
  ApiCookieAuth,
  ApiSecurity,
} from "@nestjs/swagger";
type SchemaObject = Exclude<
  Extract<Parameters<typeof ApiBody>[0], { schema: unknown }>["schema"],
  { $ref: string }
>;
import type { Request, Response } from "express";
import {
  errorMessages,
  UseCaseError,
  type UseCaseErrorCode,
} from "@gemeinde/foundation";
import { isIPv6 } from "node:net";
import { z } from "zod";
import type { Actor } from "./access";
import { COOKIE } from "./config";
import {
  isTransactionAbort,
  prismaErrorCode,
  prismaErrorCodes,
} from "./database-transaction";

type Contract = {
  body?: z.ZodType;
  formFiles?: Record<string, boolean>;
  /**
   * Accepts a plain form instead of JSON, as mail programs send it. The check
   * for requests from other sites stays.
   */
  plainForm?: true;
  query?: z.ZodObject;
  params?: z.ZodObject;
  response?:
    | z.ZodType
    | "csv"
    | "event-stream"
    | "document-file"
    | "binary-file"
    | "calendar-file"
    | "image-file"
    | "video-file"
    | "pdf-file";
  code?: number;
  summary: string;
};

/** Schemas that refer to themselves; they need a name in the OpenAPI document. */
export const namedSchemas: Record<string, object> = {};
const definitions = "#/definitions/";

/** Moves named schemas out of a schema and points the references there. */
function hoist(schema: z.core.JSONSchema.JSONSchema) {
  if (!schema.definitions) return schema;
  const text = JSON.stringify(schema).replaceAll(
    definitions,
    "#/components/schemas/",
  );
  const { definitions: named, ...rest } = JSON.parse(text) as typeof schema;
  Object.assign(namedSchemas, named);
  return rest;
}

const jsonSchema = (schema: z.ZodType, input = false) => {
  const result = z.toJSONSchema(schema, {
    io: input ? "input" : "output",
    unrepresentable: "any",
    target: "draft-07",
  });
  delete result.$schema;
  return hoist(result);
};

const binary = { schema: { type: "string", format: "binary" } };
const text = { schema: { type: "string" } };
const imageContent = { "image/jpeg": binary, "image/png": binary };
const responseContent = {
  "document-file": { "application/pdf": binary, ...imageContent },
  "image-file": { ...imageContent, "image/webp": binary },
  "video-file": { "video/mp4": binary },
  "binary-file": { "application/octet-stream": binary },
  "calendar-file": { "text/calendar": text },
  "pdf-file": { "application/pdf": binary },
  csv: { "text/csv": text },
  "event-stream": { "text/event-stream": text },
};

const ROUTE = Symbol("route");
export const PUBLIC = Symbol("public");
export const REQUIREMENT = Symbol("requirement");
/** Marks routes that authenticate with the session cookie in OpenAPI. */
export const ApiSession = () => ApiCookieAuth(COOKIE);
export const Public = () =>
  applyDecorators(SetMetadata(PUBLIC, true), ApiSecurity({}));
export const ACCOUNT_SETUP = Symbol("account setup");
/** Stays reachable while an account still has to set up its second factor. */
export const AccountSetup = () => SetMetadata(ACCOUNT_SETUP, true);
/** Route-level permission gate; use cases still check their targets. */
export type Requirement = { permission: Permission | readonly Permission[] };
export const Require = (permission: Requirement["permission"]) =>
  SetMetadata(REQUIREMENT, { permission } satisfies Requirement);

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
/** Parsed value of a contract schema, the type of an `@Input(...)` parameter. */
export type Input<S extends z.ZodType> = z.output<S>;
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
    throw UseCaseError.invalid(
      errorMessages.invalid,
      result.error.issues.map(({ path, message }) => ({
        path: path.join("."),
        message,
      })),
    );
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

/** HTTP status and reason phrase for each use case error code. */
export const useCaseErrorStatus = {
  invalid: { status: 400, label: "Bad Request" },
  unauthorized: { status: 401, label: "Unauthorized" },
  forbidden: { status: 403, label: "Forbidden" },
  not_found: { status: 404, label: "Not Found" },
  conflict: { status: 409, label: "Conflict" },
  gone: { status: 410, label: "Gone" },
  too_large: { status: 413, label: "Payload Too Large" },
  unsupported_media_type: { status: 415, label: "Unsupported Media Type" },
  rate_limited: { status: 429, label: "Too Many Requests" },
} as const satisfies Record<
  UseCaseErrorCode,
  { status: number; label: string }
>;

type ErrorResponse = { status: number; body: Record<string, unknown> };

function useCaseErrorResponse(error: UseCaseError): ErrorResponse {
  const { status, label } = useCaseErrorStatus[error.code];
  return {
    status,
    body: {
      message: error.message,
      ...(error.message === label ? {} : { error: label }),
      statusCode: status,
      code: error.code,
      ...(error.details ? { details: error.details } : {}),
    },
  };
}

const prismaErrors: Partial<Record<string, ErrorResponse>> = {
  [prismaErrorCodes.uniqueConstraint]: conflictResponse(),
  [prismaErrorCodes.foreignKeyConstraint]: conflictResponse(),
  [prismaErrorCodes.recordNotFound]: {
    status: 404,
    body: { message: errorMessages.notFound },
  },
};

function conflictResponse(): ErrorResponse {
  return {
    status: 409,
    body: { message: "Die Änderung steht mit vorhandenen Daten in Konflikt." },
  };
}

/** Body parser and multipart errors that carry a client status. */
const clientErrors: Partial<Record<number, string>> = {
  400: errorMessages.invalid,
  413: "Die Anfrage ist zu groß.",
  415: "Das Format der Anfrage wird nicht unterstützt.",
};

const internalError: ErrorResponse = {
  status: 500,
  body: { message: "Interner Serverfehler." },
};

function clientErrorResponse(error: unknown): ErrorResponse | undefined {
  if (
    !(error instanceof Error) ||
    !("status" in error) ||
    typeof error.status !== "number"
  )
    return undefined;
  const message = clientErrors[error.status];
  return message ? { status: error.status, body: { message } } : undefined;
}

/** The status and JSON body for any error a request handler raised. */
export function errorResponse(error: unknown): ErrorResponse {
  if (error instanceof HttpException) {
    const body = error.getResponse();
    return {
      status: error.getStatus(),
      body: typeof body === "string" ? { message: body } : { ...body },
    };
  }
  if (error instanceof UseCaseError) return useCaseErrorResponse(error);
  if (isTransactionAbort(error)) return conflictResponse();
  const prismaCode = prismaErrorCode(error);
  if (prismaCode) return prismaErrors[prismaCode] ?? internalError;
  return clientErrorResponse(error) ?? internalError;
}

@Catch()
export class Errors implements ExceptionFilter {
  private readonly logger = new Logger(Errors.name);

  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = errorResponse(error);
    if (status === internalError.status) this.logInternal(error);
    res.status(status).json({ error: { ...body, status } });
  }

  private logInternal(error: unknown) {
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
}

export function getContract(reflector: Reflector, context: ExecutionContext) {
  return reflector.get<Contract | undefined>(ROUTE, context.getHandler());
}

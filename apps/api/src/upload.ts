import {
  createParamDecorator,
  UseInterceptors,
  type ExecutionContext,
} from "@nestjs/common";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import { UseCaseError } from "@gemeinde/foundation";
import type { Request } from "express";

/** A file part that Multer kept in memory. */
export type UploadedFile = {
  originalname: string;
  buffer: Buffer<ArrayBuffer>;
};

const bytesPerMebibyte = 1024 * 1024;

/** A byte limit as the whole MiB value shown in upload messages. */
export function mebibytes(bytes: number) {
  return Math.floor(bytes / bytesPerMebibyte);
}

/**
 * Accepts exactly one multipart file in `field` and at most `textFields`
 * further parts, none by default. The
 * limit is one byte above the allowed size so that the use case can reject an
 * oversized file with its own message.
 */
export function singleFileUpload({
  field,
  limit,
  textFields = 0,
}: {
  field: string;
  limit: number;
  textFields?: number;
}) {
  return UseInterceptors(
    FileFieldsInterceptor([{ name: field, maxCount: 1 }], {
      limits: {
        files: 1,
        fields: textFields,
        parts: 2 + textFields,
        fileSize: limit + 1,
      },
      defParamCharset: "utf8",
    }),
  );
}

/** The first file Multer stored for `field`, if any. */
export function uploadedFile(
  request: Request,
  field: string,
): UploadedFile | undefined {
  const files: unknown = Reflect.get(request, "files");
  if (!files || typeof files !== "object" || !Object.hasOwn(files, field))
    return undefined;
  const entries: unknown = Reflect.get(files, field);
  return Array.isArray(entries)
    ? (entries[0] as UploadedFile | undefined)
    : undefined;
}

/** Returns the uploaded file or rejects the request with `message`. */
export function requireFile(request: Request, field: string, message: string) {
  const file = uploadedFile(request, field);
  if (!file) throw UseCaseError.invalid(message);
  return file;
}

/** Injects the required file of a multipart field; a missing file is invalid. */
export const RequiredFile = createParamDecorator(
  (
    { field, message }: { field: string; message: string },
    context: ExecutionContext,
  ) =>
    requireFile(context.switchToHttp().getRequest<Request>(), field, message),
);

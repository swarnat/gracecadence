import { z } from "zod";

export const id = z.uuid();
export const name = z.string().trim().min(1).max(150);
export const longText = z.string().max(10000);
export const revision = z.number().int().min(0).max(2147483646);
export const instant = z.iso.datetime({ offset: true });
export const shortText = z.string().trim().max(300);
export const token = z.string().min(32).max(128);
export const email = z.email().max(254).toLowerCase();
export const date = z.iso.date();
/** Point in time a record was archived, published or answered; null while open. */
export const archiveDate = instant.nullable();

/** Response and parameter shapes that every HTTP resource shares. */
export const ok = z.object({ ok: z.literal(true) });
export const archived = z.object({ archived: z.boolean() });
export const boolQuery = z.enum(["true", "false"]).optional();
/** How many entries of a public list somebody wants, for a preview. */
export const previewLimit = z.coerce.number().int().min(1).max(300).optional();
export const idParam = z.object({ id });
export const health = z.object({ status: z.literal("ok") });

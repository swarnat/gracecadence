import { z } from "zod";
import { id } from "./scalars.js";

/** A website as browsers name it, for example `https://www.example.org`. */
const website = z
  .url({
    protocol: /^https$/u,
    hostname: z.regexes.domain,
    error:
      "Gib die vollständige Adresse der Website an. Sie beginnt mit https:// und enthält keine Platzhalter.",
  })
  .max(300);

export const embedOriginInput = z.object({ website });
/** A website that may show the pages for embedding. */
export const embedOrigin = z.object({ id, origin: z.string() });

/**
 * Allows a website to embed the public lists. Only its origin counts, so the
 * path of the address is dropped. Allowing it again changes nothing.
 *
 * Rights: `settings.manage`. Errors: `invalid` for anything but a complete
 * https address. One transaction.
 */
export const embedOriginsAddCommand = z.object({
  name: z.literal("embed-origins.add.v1"),
  input: embedOriginInput,
});
/** Blocks the website again. Same rights; `not_found` if it is not listed. */
export const embedOriginsRemoveCommand = z.object({
  name: z.literal("embed-origins.remove.v1"),
  embedOriginId: id,
});
/** Needs `settings.manage`. */
export const embedOriginsListQuery = z.object({
  name: z.literal("embed-origins.list.v1"),
});

export type EmbedOrigin = z.infer<typeof embedOrigin>;
export type EmbedOriginsAddCommand = z.infer<typeof embedOriginsAddCommand>;
export type EmbedOriginsRemoveCommand = z.infer<
  typeof embedOriginsRemoveCommand
>;
export type EmbedOriginsListQuery = z.infer<typeof embedOriginsListQuery>;

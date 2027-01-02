import { z } from "zod";
import { name } from "./scalars.js";

/** What the public pages may show; an area without content stays hidden. */
export const publicAreaKeys = [
  "events",
  "offers",
  "newsletters",
  "contact",
] as const;
export type PublicAreaKey = (typeof publicAreaKeys)[number];

/** The frame around every page that is open to everybody. */
export const publicFrame = z.object({
  parish: name,
  imprintUrl: z.url().nullable(),
  privacyUrl: z.url().nullable(),
  /** The areas that have something to show at the moment. */
  areas: z.enum(publicAreaKeys).array(),
});

/** No rights needed. Never fails for lack of content. */
export const publicPagesGetFrameQuery = z.object({
  name: z.literal("public-pages.get-frame.v1"),
});

export type PublicFrame = z.infer<typeof publicFrame>;
export type PublicPagesGetFrameQuery = z.infer<typeof publicPagesGetFrameQuery>;

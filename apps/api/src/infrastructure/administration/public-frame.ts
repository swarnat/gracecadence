import { defaultSettings } from "@gemeinde/contracts/administration";
import {
  publicAreaKeys,
  type PublicAreaKey,
  type PublicFrame,
} from "@gemeinde/contracts/public-pages";
import type { Database } from "../../database";

/** Tells for each area whether its public page has something to show. */
export type PublicAreas = Record<PublicAreaKey, () => Promise<boolean>>;

/** The frame names each field, so that no other setting becomes public. */
export const createPublicFrame =
  (db: Database, areas: PublicAreas) => async (): Promise<PublicFrame> => {
    const settings =
      (await db.readClient("administration").settings.findFirst({
        select: { name: true, imprintUrl: true, privacyUrl: true },
      })) ?? defaultSettings;
    const shown = await Promise.all(publicAreaKeys.map((key) => areas[key]()));
    return {
      parish: settings.name,
      imprintUrl: settings.imprintUrl,
      privacyUrl: settings.privacyUrl,
      areas: publicAreaKeys.filter((_, index) => shown[index]),
    };
  };

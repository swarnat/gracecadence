import {
  access,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { constants } from "node:fs";
import { join } from "node:path";
import type { ImageFiles } from "@gemeinde/backend/images";
import { imageSize, type ImageSize } from "@gemeinde/contracts/images";

const suffix = ".webp";
const partial = ".partial";
const missing = (error: unknown) =>
  error instanceof Error && "code" in error && error.code === "ENOENT";

/** The id of an image from the name of one of its files. */
const idOf = (fileName: string) => fileName.split(".", 1)[0] ?? "";

/**
 * Image files on the disk, spread over folders named after the first two
 * characters of their id. A file never changes once it is there, which the
 * backup relies on.
 */
export function createImageFiles(filesDirectory: () => string) {
  const root = () => join(filesDirectory(), "images");
  const folder = (id: string) => join(root(), id.slice(0, 2));
  const path = (id: string, size: ImageSize) =>
    join(folder(id), `${id}.${size}${suffix}`);

  async function writtenIn(directory: string, time: Date) {
    const ids = [];
    for (const name of await readdir(directory)) {
      const { mtime } = await stat(join(directory, name));
      if (mtime < time) ids.push(idOf(name));
    }
    return ids;
  }

  return {
    /** Fails at the start instead of at the first upload. */
    prepare: async () => {
      await mkdir(root(), { recursive: true });
      await access(root(), constants.W_OK);
    },
    write: async (id: string, copies: Record<ImageSize, Uint8Array>) => {
      await mkdir(folder(id), { recursive: true });
      for (const size of imageSize.options) {
        const target = path(id, size);
        await writeFile(target + partial, copies[size]);
        await rename(target + partial, target);
      }
    },
    read: async (id: string, size: ImageSize) => {
      try {
        return new Uint8Array(await readFile(path(id, size)));
      } catch (error) {
        if (missing(error)) return null;
        throw error;
      }
    },
    remove: async (id: string) => {
      for (const size of imageSize.options)
        for (const file of [path(id, size), path(id, size) + partial])
          await rm(file, { force: true });
    },
    writtenBefore: async (time: Date) => {
      const ids = new Set<string>();
      for (const name of await readdir(root()))
        for (const id of await writtenIn(join(root(), name), time)) ids.add(id);
      return [...ids];
    },
  } satisfies ImageFiles & Record<string, unknown>;
}
export type ImageFileStore = ReturnType<typeof createImageFiles>;

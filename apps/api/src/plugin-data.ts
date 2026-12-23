import type { PluginState } from "@prisma/client";
import { z } from "zod";
import { parseInput } from "@gemeinde/foundation";

import type { Plugin, Values } from "./plugin-api";
type Fields = Plugin["history"][number]["fields"];
const types = {
  integer: z.int(),
  text: z.string().max(4096),
  boolean: z.boolean(),
};
export function validate(fields: Fields, data: unknown): Values {
  const shape = Object.fromEntries(
    Object.entries(fields).map(([name, type]) => [name, types[type]]),
  );
  return parseInput(z.strictObject(shape), data);
}
export function signature(plugin: Plugin, revision: number) {
  return JSON.stringify(
    plugin.history
      .slice(0, revision)
      .map((step) => Object.entries(step.fields).sort()),
  );
}
export function persisted(plugin: Plugin, row: PluginState) {
  const step = plugin.history[row.revision - 1];
  if (!step || row.signature !== signature(plugin, row.revision))
    throw new Error("Unvereinbarer Plugin-Datenstand.");
  return validate(step.fields, row.data);
}

export function currentState(plugin: Plugin, row: PluginState) {
  if (row.revision !== plugin.history.length)
    throw new Error("Plugin-Migration erforderlich.");
  return Object.freeze(persisted(plugin, row));
}

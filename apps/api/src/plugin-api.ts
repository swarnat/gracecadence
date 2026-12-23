import { z } from "zod";
import { permission } from "@gemeinde/contracts/access";
import { keysOf } from "@gemeinde/foundation";
import {
  pluginIdentifier as identifier,
  type settings,
} from "@gemeinde/contracts/administration";

export const enabledModules = z.strictObject({
  documents: z.boolean(),
  announcements: z.boolean(),
  resources: z.boolean(),
  songs: z.boolean(),
  agenda: z.boolean(),
});
type Modules = z.infer<typeof enabledModules>;
const version = z
  .string()
  .regex(/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/);
const fields = z.record(identifier, z.enum(["integer", "text", "boolean"]));
export type Values = Record<string, string | number | boolean>;
function callback<T>() {
  return z.custom<T>((value) => typeof value === "function");
}
const manifest = z.strictObject({
  id: identifier,
  api: z.literal(1),
  version,
  requires: z.record(identifier, version),
  modules: z.array(enabledModules.keyof()),
  history: z
    .array(
      z.strictObject({
        fields,
        upgrade: callback<(previous: Readonly<Values>) => Values>(),
      }),
    )
    .min(1),
  operations: z.array(
    z.strictObject({
      name: identifier,
      permission,
      input: fields,
      run: callback<
        (state: Readonly<Values>, input: Readonly<Values>) => Values
      >(),
    }),
  ),
  acceptSettings:
    callback<
      (
        input: Readonly<z.infer<typeof settings>>,
        state: Readonly<Values>,
      ) => boolean
    >().optional(),
});
export type Plugin = z.infer<typeof manifest>;
function unique(names: string[]) {
  if (new Set(names).size !== names.length)
    throw new Error("Doppelte Plugin-Registrierung.");
}
export function resolvePlugins(
  installed: readonly Plugin[],
  selected: string[],
  modules: Modules,
) {
  unique(selected);
  unique(installed.map((plugin) => plugin.id));
  const available = new Map(installed.map((plugin) => [plugin.id, plugin]));
  const active = new Map<string, Plugin>();
  for (const id of selected) {
    const plugin = manifest.parse(available.get(id));
    unique(plugin.operations.map((op) => op.name));
    if (plugin.modules.some((key) => !modules[key]) || keyCollision(id))
      throw new Error("Plugin-Modul fehlt oder Name ist belegt.");
    active.set(id, plugin);
  }
  const ordered: Plugin[] = [];
  const visiting = new Set<string>();
  function visit(plugin: Plugin) {
    if (ordered.includes(plugin)) return;
    if (visiting.has(plugin.id))
      throw new Error("Zyklische Plugin-Abhängigkeit.");
    visiting.add(plugin.id);
    for (const key of keysOf(plugin.requires).sort()) {
      const required = active.get(key);
      if (!required || required.version !== plugin.requires[key])
        throw new Error("Inkompatible Plugin-Abhängigkeit.");
      visit(required);
    }
    ordered.push(plugin);
  }
  for (const id of [...active.keys()].sort()) {
    const plugin = active.get(id);
    if (plugin) visit(plugin);
  }
  return ordered;
}
function keyCollision(id: string) {
  return enabledModules.keyof().safeParse(id).success;
}

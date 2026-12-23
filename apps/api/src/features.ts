import { parishNote } from "./parish-note";
import { z } from "zod";
import { enabledModules, resolvePlugins } from "./plugin-api";
const configuration = z.strictObject({
  modules: enabledModules.partial().default({}),
  plugins: z.array(z.string()).default([]),
});
export function configure(raw = "{}") {
  const { modules, plugins } = configuration.parse(JSON.parse(raw));
  const songs = modules.songs ?? true;
  if (!songs && modules.agenda)
    throw new Error("Ablaufpläne benötigen Lieder.");
  const enabled = {
    documents: true,
    announcements: true,
    resources: true,
    agenda: songs,
    songs,
    ...modules,
  };
  return {
    modules: enabled,
    plugins: resolvePlugins([parishNote], plugins, enabled),
  };
}

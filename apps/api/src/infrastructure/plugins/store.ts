import { z } from "zod";
import type { Database } from "../../database";
import type { Plugin, Values } from "../../plugin-api";
import { executePlugin } from "@gemeinde/backend/administration";
import type { PluginCommand } from "@gemeinde/contracts/administration";
import { requireFound, UseCaseError } from "@gemeinde/foundation";
import { principal, type Actor } from "../../access";
import { features } from "../../config";
import { writeCheck, type WriteDeps } from "../write-transaction";
import {
  validate,
  persisted,
  signature,
  currentState,
} from "../../plugin-data";
export async function activate(db: Database, plugins: readonly Plugin[]) {
  if (!plugins.length) return;
  await db.writeOwned("plugins", null, async (tx) => {
    const rows = await tx.pluginState.findMany({
      where: { id: { in: plugins.map((p) => p.id) } },
    });
    const plans = plugins.map((plugin) => {
      const row = rows.find((item) => item.id === plugin.id);
      return {
        plugin,
        revision: row?.revision ?? 0,
        previous: row ? persisted(plugin, row) : {},
      };
    });
    for (const { plugin, revision, previous } of plans) {
      if (revision === plugin.history.length) continue;
      let data: Values = previous;
      for (const step of plugin.history.slice(revision))
        data = validate(step.fields, step.upgrade(Object.freeze(data)));
      const id = plugin.id;
      const update = {
        revision: plugin.history.length,
        signature: signature(plugin, plugin.history.length),
        data,
      };
      if (revision)
        await tx.pluginState.update({ where: { id }, data: update });
      else await tx.pluginState.create({ data: { id, ...update } });
    }
  });
}

function lookup(command: PluginCommand) {
  const plugin = requireFound(
    features.plugins.find((item) => item.id === command.plugin),
  );
  const action = requireFound(
    plugin.operations.find((item) => item.name === command.action),
  );
  return { plugin, action };
}
export function pluginHandler(deps: WriteDeps) {
  return (actor: Actor, command: PluginCommand) =>
    executePlugin(principal(actor), command, {
      permission: (parsed) => lookup(parsed).action.permission,
      write: (parsed) =>
        deps.db.writeOwned(
          "plugins",
          actor.personId,
          async (tx) => {
            const { plugin, action } = lookup(parsed);
            const where = { id: plugin.id };
            const row = requireFound(
              await tx.pluginState.findUnique({ where }),
            );
            const current = requireFound(plugin.history.at(-1));
            const state = currentState(plugin, row);
            const input = validate(action.input, parsed.input);
            const data = validate(
              current.fields,
              action.run(state, Object.freeze(input)),
            );
            await tx.pluginState.update({ where, data: { data } });
            return { saved: true };
          },
          writeCheck(deps, actor),
        ),
    });
}

const result = z.boolean();
export function settingsGuard(db: Database) {
  return async (data: { name: string; reminderHours: number }) => {
    for (const plugin of features.plugins) {
      if (!plugin.acceptSettings) continue;
      const row = requireFound(
        await db
          .readClient("plugins")
          .pluginState.findUnique({ where: { id: plugin.id } }),
      );
      if (
        !result.parse(
          plugin.acceptSettings(
            Object.freeze({ ...data }),
            currentState(plugin, row),
          ),
        )
      )
        throw UseCaseError.invalid(
          "Die Gemeindeeinstellungen erfüllen die Plugin-Vorgaben nicht.",
        );
    }
  };
}

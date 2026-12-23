import {
  pluginCommand,
  type PluginCommand,
} from "@gemeinde/contracts/administration";
import type { Permission } from "@gemeinde/contracts/access";
import {
  assertWritable,
  parseInput,
  requirePermission,
  type Principal,
} from "@gemeinde/foundation";
type Port = {
  permission(command: PluginCommand): Permission;
  write(command: PluginCommand): Promise<{ saved: boolean }>;
};
export async function executePlugin(
  actor: Principal<Permission>,
  command: PluginCommand,
  port: Port,
) {
  const parsed = parseInput(pluginCommand, command);
  assertWritable(actor);
  requirePermission(actor, port.permission(parsed));
  return port.write(parsed);
}

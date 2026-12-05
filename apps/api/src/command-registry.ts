import { UseCaseError } from "@gemeinde/foundation";
import type { Permission } from "@gemeinde/shared";
import type { z } from "zod";

type CommandSchema = z.ZodObject<{ name: z.ZodLiteral<string> }>;

export function registerOperation<S extends CommandSchema, Context, Result>(
  schema: S,
  permissions: readonly Permission[],
  handler: (context: Context, command: z.output<S>) => Result | Promise<Result>,
) {
  return {
    name: schema.shape.name.value as z.output<S>["name"],
    schema,
    permissions,
    async run(context: Context, input: unknown): Promise<Result> {
      const parsed = schema.safeParse(input);
      if (!parsed.success)
        throw new UseCaseError(
          "invalid",
          parsed.error.issues[0]?.message ?? "Die Eingaben sind ungültig.",
        );
      // The use case resolves the target and checks its permissions in its transaction.
      return handler(context, parsed.data);
    },
  };
}

type Entry<Context> = {
  name: string;
  schema: CommandSchema;
  permissions: readonly Permission[];
  run(context: Context, input: unknown): Promise<unknown>;
};

export function createOperationRegistry<
  Context,
  const Entries extends Record<string, Entry<Context>>,
>(
  entries: Entries & { [Name in keyof Entries]: { name: Name } },
  authorize?: (context: Context) => void,
  unknownMessage = "Unbekannter Command.",
) {
  type Command = z.input<Entries[keyof Entries]["schema"]>;
  type Result<C extends Command> = ReturnType<Entries[C["name"]]["run"]>;

  return {
    describe() {
      return Object.values(entries).map(({ name, permissions }) => ({
        name,
        permissions: [...permissions],
      }));
    },
    execute<C extends Command>(context: Context, command: C): Result<C> {
      const name = (command as Command | null | undefined)?.name;
      const entry =
        typeof name === "string" && Object.hasOwn(entries, name)
          ? entries[name]
          : undefined;
      if (!entry) throw new UseCaseError("invalid", unknownMessage);
      authorize?.(context);
      return entry.run(context, command) as Result<C>;
    },
  };
}

export {
  createOperationRegistry as createCommandRegistry,
  registerOperation as registerCommand,
};

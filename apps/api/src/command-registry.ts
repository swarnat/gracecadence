import { parseInput, UseCaseError } from "@gemeinde/foundation";
import type { z } from "zod";

type OperationSchema = z.ZodObject<{ name: z.ZodLiteral<string> }>;

/**
 * One registered command or query: the contract schema and the use case that
 * runs it. The handler receives the parsed command unchanged; the use case
 * checks writability and permissions itself.
 */
export function operation<S extends OperationSchema, Context, Result>(
  schema: S,
  handler: (context: Context, command: z.output<S>) => Result | Promise<Result>,
) {
  return {
    name: schema.shape.name.value as z.output<S>["name"],
    schema,
    async run(context: Context, input: unknown): Promise<Result> {
      return handler(context, parseInput(schema, input));
    },
  };
}

type Operation = {
  name: string;
  schema: OperationSchema;
  run(context: never, input: unknown): Promise<unknown>;
};

type RegistryOptions<Context> = {
  /** Runs before every operation, e.g. to reject writes of a simulation. */
  authorize?: (context: Context) => void;
  unknownMessage: string;
};

/** Looks up an operation by its versioned name and runs it. */
export function createRegistry<const Operations extends readonly Operation[]>(
  operations: Operations,
  options: RegistryOptions<Parameters<Operations[number]["run"]>[0]>,
) {
  type Entry = Operations[number];
  type Context = Parameters<Entry["run"]>[0];
  type Command = z.input<Entry["schema"]>;
  type Result<C extends Command> = ReturnType<
    Extract<Entry, { name: C["name"] }>["run"]
  >;

  const byName = new Map<string, Entry>();
  for (const entry of operations) {
    if (byName.has(entry.name))
      throw new Error(`${entry.name} ist mehrfach registriert.`);
    byName.set(entry.name, entry);
  }

  return {
    /** The registered operation names, e.g. for consistency tests. */
    names: () => [...byName.keys()],
    execute<C extends Command>(context: Context, command: C): Result<C> {
      const name = (command as Command | null | undefined)?.name;
      const entry = typeof name === "string" ? byName.get(name) : undefined;
      if (!entry) throw UseCaseError.invalid(options.unknownMessage);
      options.authorize?.(context);
      return entry.run(context, command) as Result<C>;
    },
  };
}

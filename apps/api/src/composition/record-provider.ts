import { keysOf } from "@gemeinde/foundation";
import type { FactoryProvider, InjectionToken } from "@nestjs/common";

/**
 * A provider whose factory receives its dependencies as one named object
 * instead of a positional list that must match a parallel `inject` array.
 */
export function recordProvider<Deps extends object, Value>(
  provide: InjectionToken,
  tokens: { [Key in keyof Deps]: InjectionToken },
  factory: (deps: Deps) => Value,
): FactoryProvider<Value> {
  const keys = keysOf(tokens);
  return {
    provide,
    inject: keys.map((key) => tokens[key]),
    useFactory: (...values: unknown[]) =>
      factory(
        Object.fromEntries(
          keys.map((key, index) => [key, values[index]]),
        ) as Deps,
      ),
  };
}

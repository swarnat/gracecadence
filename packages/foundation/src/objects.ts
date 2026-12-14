/** `Object.keys` with the key type of a record whose keys are known. */
export function keysOf<T extends object>(record: T) {
  return Object.keys(record) as (keyof T & string)[];
}

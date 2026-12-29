export interface DuplicateLookup {
  /** Ids of the people merged into one of these. */
  mergedInto(personIds: string[]): Promise<string[]>;
}

/** The person after all duplicates, also those merged in several steps. */
export async function withDuplicates(tx: DuplicateLookup, id: string) {
  const people = [id];
  for (let merged = people; merged.length;) {
    merged = await tx.mergedInto(merged);
    people.unshift(...merged);
  }
  return people;
}

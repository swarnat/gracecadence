/**
 * Uploads files one after the other, so the list keeps the chosen order. A
 * failing file does not hold up the others; returns a line for each of them.
 */
export async function uploadEach(
  files: readonly File[],
  upload: (file: File) => Promise<unknown>,
  /** The reason if the failure names none. */
  unknownReason: string,
) {
  const failures: string[] = [];
  for (const file of files)
    try {
      await upload(file);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : unknownReason;
      failures.push(file.name + " · " + reason);
    }
  return failures;
}

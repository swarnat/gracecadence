/**
 * Hands recipients to the mail page. Up to several hundred ids do not fit in an
 * address, so they wait here until the page takes them.
 */
let waiting: string[] | undefined;

export function requestMailTo(personIds: readonly string[]) {
  waiting = [...new Set(personIds)];
}

/** The requested recipients; a second call no longer returns them. */
export function takeMailRecipients() {
  const taken = waiting;
  waiting = undefined;
  return taken;
}

import type { AppConfig } from "../config";
import { digest, unseal, unsealLegacy } from "../primitives";

export type Secrets = Pick<
  AppConfig["env"],
  "APP_SECRET" | "APP_SECRET_PREVIOUS"
>;
export type SecretChange = { secret: string; previous: string };
/** The new token of a mailed link by its replaced one. */
export type RenewedTokens = Map<string, string>;

/** Rows per transaction, so that none of them runs into the time limit. */
const batchSize = 50;

export const unreadableSecrets =
  "APP_SECRET passt nicht zu den gespeicherten Daten. Trage den bisherigen Wert in APP_SECRET_PREVIOUS ein und starte die Anwendung neu. Ist er verloren, hilft die Betriebsanleitung unter „Schlüssel verloren“ weiter.";

/**
 * Opens a stored value and tells whether it has to be sealed anew. Raises an
 * error if none of the secrets fits.
 */
export function openStored(secrets: Secrets, value: string) {
  const { APP_SECRET: current, APP_SECRET_PREVIOUS: previous } = secrets;
  const attempts = [
    { read: unseal, secret: current, stale: false },
    { read: unsealLegacy, secret: current, stale: true },
    { read: unseal, secret: previous, stale: true },
    { read: unsealLegacy, secret: previous, stale: true },
  ];
  for (const { read, secret, stale } of attempts) {
    if (!secret) continue;
    try {
      return { text: read(secret, value), stale };
    } catch {
      // Authenticated encryption: another secret sealed this value.
    }
  }
  throw new Error(unreadableSecrets);
}

export function* batches<T>(rows: readonly T[]) {
  for (let start = 0; start < rows.length; start += batchSize)
    yield rows.slice(start, start + batchSize);
}

/**
 * The updates that move links to the new secret. Records every token, also of
 * rows an interrupted run has already updated.
 */
export function outdatedLinks(
  rows: readonly { id: string; digest: string }[],
  tokenOf: (secret: string, id: string) => string,
  { secret, previous }: SecretChange,
  tokens: RenewedTokens,
) {
  return rows.flatMap((row) => {
    const token = tokenOf(secret, row.id);
    tokens.set(tokenOf(previous, row.id), token);
    const data = { digest: digest(token) };
    return data.digest === row.digest ? [] : [{ where: { id: row.id }, data }];
  });
}

/** Puts the new tokens into a mail that still waits for delivery. */
export function renewLinks(text: string, tokens: RenewedTokens) {
  return text.replace(
    /#token=([\w-]+)/g,
    (_link, token: string) => "#token=" + (tokens.get(token) ?? token),
  );
}

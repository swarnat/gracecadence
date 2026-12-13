import { Inject, Injectable } from "@nestjs/common";
import { minutes, UseCaseError } from "@gemeinde/foundation";
import {
  concatMap,
  defer,
  finalize,
  takeUntil,
  takeWhile,
  throwError,
  timer,
} from "rxjs";
import type { Actor } from "./access";
import { Auth } from "./auth";
import { PersonalServiceUpdates } from "./personal-service-updates";

/** Each open stream costs a socket and a session check per change. */
export const streamsPerAccount = 5;
/** A stream closes after this time; the client reconnects with a fresh session check. */
const streamLifetime = minutes(5);

/**
 * Live updates of a person's own service assignments. The service counts the
 * open streams per account and ends a stream once its session is no longer
 * current.
 */
@Injectable()
export class AssignmentStreamService {
  private readonly openStreams = new Map<string, number>();

  constructor(
    @Inject(Auth) private readonly auth: Auth,
    private readonly updates: PersonalServiceUpdates,
  ) {}

  /** The number of streams the account currently holds open. */
  openFor(accountId: string) {
    return this.openStreams.get(accountId) ?? 0;
  }

  /** Opens a stream; an arrow property, so the registry can pass it on. */
  readonly watch = async (actor: Actor) => {
    const sessionIsCurrent = () => this.auth.isCurrentSession(actor);
    if (!(await sessionIsCurrent())) throw UseCaseError.unauthorized();
    const key = actor.accountId;
    // Checked early for a clear error before the stream starts, and again when
    // the slot is reserved, because concurrent requests pass the first check.
    if (this.isFull(key)) throw tooManyStreams();
    return defer(() => {
      if (this.isFull(key)) return throwError(tooManyStreams);
      this.openStreams.set(key, this.openFor(key) + 1);
      return this.updates.forPerson(actor.personId).pipe(
        concatMap(async (update) =>
          (await sessionIsCurrent()) ? update : null,
        ),
        takeWhile((update) => update !== null),
        takeUntil(timer(streamLifetime)),
        finalize(() => this.release(key)),
      );
    });
  };

  private isFull(key: string) {
    return this.openFor(key) >= streamsPerAccount;
  }

  private release(key: string) {
    const count = this.openFor(key) - 1;
    if (count > 0) this.openStreams.set(key, count);
    else this.openStreams.delete(key);
  }
}

function tooManyStreams() {
  return new UseCaseError(
    "rate_limited",
    "Zu viele geöffnete Ansichten. Schließe andere Fenster und lade neu.",
  );
}

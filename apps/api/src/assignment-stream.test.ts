import { firstValueFrom, Subject, toArray, take, lastValueFrom } from "rxjs";
import { describe, expect, it, vi } from "vitest";
import type { Actor } from "./access";
import {
  AssignmentStreamService,
  streamsPerAccount,
} from "./assignment-stream";
import type { Auth } from "./auth";
import type { PersonalServiceUpdates } from "./personal-service-updates";

const actor = {
  personId: "person",
  accountId: "account",
  sessionId: "session",
  simulation: false,
  name: "Mitglied",
  totpEnabled: false,
  rights: [],
} satisfies Actor;

function service(sessionActive: () => boolean = () => true) {
  const changes = new Subject<{ data: { changed: boolean } }>();
  const auth = {
    isCurrentSession: vi.fn(() => Promise.resolve(sessionActive())),
  };
  const updates = { forPerson: vi.fn(() => changes.asObservable()) };
  return {
    changes,
    streams: new AssignmentStreamService(
      auth as unknown as Auth,
      updates as unknown as PersonalServiceUpdates,
    ),
  };
}

describe("Live-Ansicht der eigenen Dienste", () => {
  it("weist eine beendete Sitzung ab", async () => {
    const { streams } = service(() => false);
    await expect(streams.watch(actor)).rejects.toMatchObject({
      code: "unauthorized",
    });
  });

  it("begrenzt die offenen Ansichten je Konto und gibt sie beim Schließen frei", async () => {
    const { streams } = service();
    const open = await Promise.all(
      Array.from({ length: streamsPerAccount }, () => streams.watch(actor)),
    );
    const subscriptions = open.map((stream) => stream.subscribe());
    expect(streams.openFor(actor.accountId)).toBe(streamsPerAccount);
    await expect(streams.watch(actor)).rejects.toMatchObject({
      code: "rate_limited",
    });
    subscriptions.forEach((subscription) => subscription.unsubscribe());
    expect(streams.openFor(actor.accountId)).toBe(0);
    await expect(streams.watch(actor)).resolves.toBeDefined();
  });

  it("leitet Änderungen weiter und endet, sobald die Sitzung abläuft", async () => {
    let active = true;
    const { streams, changes } = service(() => active);
    const stream = await streams.watch(actor);
    const received = lastValueFrom(stream.pipe(toArray()));
    changes.next({ data: { changed: true } });
    await vi.waitFor(() => expect(streams.openFor(actor.accountId)).toBe(1));
    active = false;
    changes.next({ data: { changed: true } });
    await expect(received).resolves.toEqual([{ data: { changed: true } }]);
    expect(streams.openFor(actor.accountId)).toBe(0);
  });

  it("liefert die erste Änderung", async () => {
    const { streams, changes } = service();
    const first = firstValueFrom((await streams.watch(actor)).pipe(take(1)));
    changes.next({ data: { changed: true } });
    await expect(first).resolves.toEqual({ data: { changed: true } });
  });
});

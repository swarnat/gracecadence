import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useSession } from "./session";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock("./api", async (original) => ({
  ...(await original<typeof import("./api")>()),
  api: { GET: get, POST: post },
}));
const actor = {
  personId: "p1",
  name: "Anna",
  simulation: false,
  totpEnabled: false,
  secondFactorMissing: false,
  rights: [],
};
const modules = {
  songs: true,
  agenda: true,
  announcements: true,
  documents: true,
  resources: true,
};
function ok(data: unknown) {
  return { data, response: new Response(null, { status: 200 }) };
}
function pending() {
  let resolve!: (value: ReturnType<typeof ok>) => void;
  const promise = new Promise<ReturnType<typeof ok>>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

describe("session prerequisite lifecycle", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.resetAllMocks();
  });

  it("keeps a ready account mounted when refreshing the same identity", async () => {
    get
      .mockResolvedValueOnce(ok(actor))
      .mockResolvedValueOnce(ok(modules))
      .mockResolvedValueOnce(ok({ ...actor, totpEnabled: true }));
    const session = useSession();
    await session.prepare();
    await session.load();
    expect(session.bootstrap).toBe("ready");
    expect(session.modules).toEqual(modules);
    expect(session.actor?.totpEnabled).toBe(true);
  });

  it.each(["login", "simulate", "prepare"] as const)(
    "keeps the newest modules when %s supersedes pending features",
    async (transition) => {
      const features = pending();
      const disabled = {
        songs: false,
        agenda: false,
        resources: false,
        announcements: false,
        documents: false,
      };
      const newerActor = {
        ...actor,
        name: "Berta",
        simulation: transition === "simulate",
      };
      get
        .mockResolvedValueOnce(ok(actor))
        .mockReturnValueOnce(features.promise);
      const session = useSession();
      const previous = session.prepare();
      await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
      get.mockResolvedValueOnce(ok(newerActor));
      if (transition === "login") {
        post.mockResolvedValueOnce(ok({}));
        await session.login({
          email: "test@example.test",
          password: "password",
        });
      } else if (transition === "simulate") await session.simulate("p2");
      if (transition !== "prepare") get.mockResolvedValueOnce(ok(newerActor));
      get.mockResolvedValueOnce(ok(disabled));
      await session.prepare();
      features.resolve(ok(modules));
      expect(await previous).toBe(false);
      expect(session.modules).toEqual(disabled);
      expect(session.actor?.name).toBe("Berta");
      expect(session.bootstrap).toBe("ready");
    },
  );

  it("ignores a failed stale feature response after a new successful bootstrap", async () => {
    const features = pending();
    get.mockResolvedValueOnce(ok(actor)).mockReturnValueOnce(features.promise);
    const session = useSession();
    const previous = session.prepare();
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    get.mockResolvedValueOnce(ok(actor)).mockResolvedValueOnce(ok(modules));
    await session.prepare();
    features.resolve({
      data: undefined,
      response: new Response(null, { status: 401 }),
    });
    expect(await previous).toBe(false);
    expect(session.bootstrap).toBe("ready");
    expect(session.modules).toEqual(modules);
  });

  it("does not resurrect a session from a pending identity response after clear", async () => {
    const identity = pending();
    get.mockReturnValueOnce(identity.promise);
    const session = useSession();
    const previous = session.prepare();
    session.clear();
    identity.resolve(ok(actor));
    expect(await previous).toBe(false);
    expect(session.actor).toBeNull();
    expect(session.modules).toBeNull();
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("ignores an unauthorized response from an earlier session epoch", async () => {
    const session = useSession();
    get.mockResolvedValue(ok(actor));
    await session.load();
    const previous = session.epoch;
    await session.load();
    expect(session.rejectUnauthorized(previous)).toBe(false);
    expect(session.actor).not.toBeNull();
    expect(session.rejectUnauthorized(session.epoch)).toBe(true);
    expect(session.actor).toBeNull();
  });

  it("invalidates pending features as soon as logout starts", async () => {
    const features = pending();
    const logout = pending();
    get.mockResolvedValueOnce(ok(actor)).mockReturnValueOnce(features.promise);
    post.mockReturnValueOnce(logout.promise);
    const session = useSession();
    const preparation = session.prepare();
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    const leaving = session.logout();
    features.resolve(ok(modules));
    await preparation;
    expect(session.modules).toBeNull();
    expect(session.actor).toBeNull();
    logout.resolve(ok({}));
    await leaving;
  });

  it.each(["clear", "unauthorized"] as const)(
    "does not restore modules after %s invalidates a pending feature request",
    async (invalidation) => {
      const features = pending();
      get
        .mockResolvedValueOnce(ok(actor))
        .mockReturnValueOnce(features.promise);
      const session = useSession();
      const preparation = session.prepare();
      await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2));
      if (invalidation === "clear") session.clear();
      else expect(session.rejectUnauthorized(session.epoch)).toBe(true);
      features.resolve(ok(modules));
      await preparation;
      expect(session.modules).toBeNull();
      expect(session.actor).toBeNull();
      expect(session.bootstrap).not.toBe("ready");
    },
  );
});

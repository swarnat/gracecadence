import { requireFixture } from "../../../../tests/fixture";
import { ADMIN, PASSWORD } from "../environment";
import { linkFrom } from "../mailbox";
import type { TestEnvironment } from "./environment";

type Target = Pick<TestEnvironment, "url" | "logs">;

/** A browser-like REST client that keeps the session cookie of its login. */
export function createClient(env: Target) {
  let cookie = "";
  async function call(
    path: string,
    method = "GET",
    body?: unknown,
    extra?: HeadersInit,
  ) {
    const headers = new Headers(extra);
    if (cookie) headers.set("cookie", cookie);
    const multipart = body instanceof FormData;
    if (body !== undefined && !multipart)
      headers.set("content-type", "application/json");
    let payload: BodyInit | undefined;
    if (multipart) payload = body;
    else if (body !== undefined) payload = JSON.stringify(body);
    const response = await fetch(env.url + path, {
      method,
      headers,
      body: payload,
    });
    const session = response.headers.get("set-cookie");
    if (session?.startsWith("gemeinde_session="))
      cookie = session.split(";", 1)[0] ?? "";
    return response;
  }
  async function json<T>(
    path: string,
    method = "GET",
    body?: unknown,
  ): Promise<T> {
    const response = await call(path, method, body);
    const payload: unknown = await response.json();
    if (response.status === 500) console.error(await env.logs());
    if (!response.ok)
      throw new Error(
        `${method} ${path} ${response.status} ${JSON.stringify(payload)}`,
      );
    return payload as T;
  }
  const add = <T extends { id: string } = { id: string }>(
    path: string,
    body: unknown,
  ) => json<T>(path, "POST", body);
  return { call, json, add };
}

export type Client = ReturnType<typeof createClient>;

export async function login(
  env: Target,
  email: string,
  password = PASSWORD,
  code?: string,
) {
  const browser = createClient(env);
  await browser.add("/api/auth/login", { email, password, code });
  return browser;
}

/**
 * The client of the seeded administrator. It signs in on its first request,
 * so a test file can create it while it registers its cases.
 */
export function adminClient(env: Target): Client {
  let session: Promise<Client> | undefined;
  const ready = () => (session ??= login(env, ADMIN));
  return {
    call: async (...args) => (await ready()).call(...args),
    json: async <T>(...args: Parameters<Client["json"]>) =>
      (await ready()).json<T>(...args),
    add: async <T extends { id: string } = { id: string }>(
      ...args: Parameters<Client["add"]>
    ) => (await ready()).add<T>(...args),
  };
}

/** The one-time token from the answer link of a mail text. */
export function tokenFrom(text: string) {
  return requireFixture(
    new URLSearchParams(new URL(linkFrom(text)).hash.slice(1)).get("token"),
  );
}

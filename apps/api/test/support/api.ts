import { builders, inviter } from "./builders";
import { sharedEnvironment, type TestEnvironment } from "./environment";
import { adminClient, createClient, login } from "./http-client";

/** The clients and fixture builders for one environment. */
export function apiFor(env: TestEnvironment) {
  const office = adminClient(env);
  return {
    env,
    office,
    client: () => createClient(env),
    login: (email: string, password?: string, code?: string) =>
      login(env, email, password, code),
    invite: inviter(office, env),
    ...builders(office),
  };
}

/**
 * Everything a REST integration test file needs: the shared environment, the
 * administrator client, fresh clients and the fixture builders.
 */
export const apiTest = () => apiFor(sharedEnvironment());

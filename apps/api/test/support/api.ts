import { builders, inviter } from "./builders";
import { sharedEnvironment } from "./environment";
import { adminClient, createClient, login } from "./http-client";

/**
 * Everything a REST integration test file needs: the shared environment, the
 * administrator client, fresh clients and the fixture builders.
 */
export function apiTest() {
  const env = sharedEnvironment();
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

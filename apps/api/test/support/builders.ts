import { requireFixture } from "../../../../tests/fixture";
import { PASSWORD } from "../environment";
import { mailText } from "../mailbox";
import { today } from "./dates";
import { createClient, tokenFrom, type Client } from "./http-client";
import type { TestEnvironment } from "./environment";

/** The REST calls the builders need; Playwright tests adapt their client. */
export type Rest = Pick<Client, "add" | "json">;

type GroupType = {
  id: string;
  purpose: string;
  roles: { id: string; name: string }[];
};

/** Creates people, groups, memberships and grants through REST. */
export function builders(office: Rest) {
  async function person(
    firstName: string,
    email = firstName.toLowerCase() + "@example.test",
    extra: object = {},
  ) {
    return office.add("/api/people", {
      firstName,
      lastName: "Integration",
      email,
      ...extra,
    });
  }
  async function groupType(purpose: "USER" | "TEAM") {
    const types = await office.json<GroupType[]>("/api/group-types");
    return requireFixture(types.find((type) => type.purpose === purpose));
  }
  async function group(
    name: string,
    purpose: "USER" | "TEAM" = "TEAM",
    extra: object = {},
  ) {
    const type = await groupType(purpose);
    return {
      ...(await office.add("/api/groups", {
        name,
        typeId: type.id,
        state: "ACTIVE",
        ...extra,
      })),
      roles: type.roles,
    };
  }
  async function member(
    groupId: string,
    personId: string,
    roleId: string,
    validFrom = today,
    state = "ACTIVE",
  ) {
    return office.add("/api/groups/" + groupId + "/members", {
      personId,
      roleId,
      validFrom,
      state,
    });
  }
  async function grant(
    recipientId: string,
    permission: string,
    scope = "GLOBAL",
    scopeId?: string,
    level?: number,
  ) {
    return office.add("/api/access/grants", {
      recipientId,
      permission,
      scope,
      scopeId,
      level,
    });
  }
  return { person, groupType, group, member, grant };
}

/** Invites a person by mail and accepts the invitation with PASSWORD. */
export function inviter(
  office: Rest,
  env: Pick<TestEnvironment, "url" | "mailUrl" | "logs">,
) {
  return async function invite(id: string, email: string) {
    await office.add("/api/people/" + id + "/invitation", { email });
    const token = tokenFrom(
      await mailText(env.mailUrl, email, "Einladung zur Gemeindeplanung"),
    );
    await createClient(env).add("/api/auth/accept-invitation", {
      token,
      password: PASSWORD,
    });
    return token;
  };
}

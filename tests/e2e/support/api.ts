import type { APIRequestContext, Page } from "@playwright/test";
import {
  PASSWORD,
  PASSWORD_MIN_LENGTH,
} from "../../../apps/api/test/environment";
import { linkFrom, mailText } from "../../../apps/api/test/mailbox";
import { builders, type Rest } from "../../../apps/api/test/support/builders";
import { requireFixture } from "../../fixture";
import { expect, mail, url } from "../fixtures";

export type ID = { id: string };
export type Group = ID & { roles: { id: string; name: string }[] };
export type Person = ID & {
  firstName: string;
  lastName: string;
  email: string;
};
export type Position = ID & { state: string };

/** Adapts a Playwright request context to the REST builders of the API tests. */
function rest(api: APIRequestContext): Rest {
  async function json<T>(path: string, method = "GET", body?: unknown) {
    const response = await api.fetch(url() + path, { method, data: body });
    expect(response.ok(), path + " " + (await response.text())).toBe(true);
    return (await response.json()) as T;
  }
  return {
    json,
    add: <T extends ID = ID>(path: string, body: unknown) =>
      json<T>(path, "POST", body),
  };
}

export const post = <T = ID>(
  api: APIRequestContext,
  path: string,
  data: object,
) => rest(api).json<T>(path, "POST", data);

export const get = <T>(api: APIRequestContext, path: string) =>
  rest(api).json<T>(path);

/**
 * People, groups, memberships and grants for Playwright tests. A person gets
 * the label as last name and a matching unique address.
 */
export function fixtures(api: APIRequestContext) {
  const base = builders(rest(api));
  return {
    ...base,
    person: async (firstName: string, label: string, extra: object = {}) => ({
      ...(await base.person(
        firstName,
        (firstName + "-" + label).toLowerCase() + "@example.test",
        { lastName: label, ...extra },
      )),
      firstName,
      lastName: label,
      email: (firstName + "-" + label).toLowerCase() + "@example.test",
    }),
  };
}

/** The role of a group created by fixtures(), looked up by its name. */
export function role(group: Group, name = "Mitglied") {
  return requireFixture(group.roles.find((item) => item.name === name)).id;
}

/** An offer of a new type with one place; returns its group too. */
export async function offerFixture(
  api: APIRequestContext,
  typeName: string,
  name: string,
) {
  const type = await post<Group>(api, "/api/group-types", {
    name: typeName,
    purpose: "OFFER",
    roles: ["Mitarbeit", "Teilnehmer"],
  });
  const group = await post<Group>(api, "/api/groups", {
    name,
    typeId: type.id,
    state: "ACTIVE",
  });
  const offer = await post(api, "/api/offers", {
    groupId: group.id,
    startsOn: "2027-07-10",
    endsOn: "2027-07-17",
    deadline: "2027-05-31",
    capacity: 1,
    occupyingRoleIds: [role(type, "Teilnehmer")],
    approval: "AUTOMATIC",
    strictOrder: false,
    minAge: null,
    maxAge: null,
  });
  return { id: group.id, offerId: offer.id, type };
}

export async function emailLink(email: string, subject: string) {
  return linkFrom(await mailText(mail(), email, subject));
}

/** Sends the invitation and accepts it in the browser of the person. */
export async function invite(
  office: APIRequestContext,
  page: Page,
  person: Person,
) {
  await post(office, "/api/people/" + person.id + "/invitation", {});
  await page.goto(
    await emailLink(person.email, "Einladung zur Gemeindeplanung"),
  );
  const passwordInput = page.getByLabel("Neues Passwort");
  await expect(passwordInput).toHaveAttribute(
    "minlength",
    String(PASSWORD_MIN_LENGTH),
  );
  await passwordInput.fill(PASSWORD);
  await page.getByRole("button", { name: "Einladung annehmen" }).click();
  await expect(
    page.getByText("Dein Passwort wurde gespeichert.", { exact: false }),
  ).toBeVisible();
}

import type { Post, PostPage } from "@gemeinde/contracts/posts";
import { paragraphs } from "@gemeinde/contracts/rich-text";
import { describe, expect, it } from "vitest";
import { requireFixture } from "../../../tests/fixture";
import { apiTest } from "./support/api";
import { today } from "./support/dates";

const { env, office, login, person, group, member, grant, invite } = apiTest();
type Client = Pick<typeof office, "json" | "call" | "add">;
type Group = Awaited<ReturnType<typeof group>>;

const base = "/api/posts";
const roleOf = ({ roles }: Group, index = 0) => requireFixture(roles[index]).id;
const write = (client: Client, groupId: string, title: string, extra = {}) =>
  client.add(base, {
    groupId,
    title,
    text: paragraphs("Text"),
    roleIds: [],
    ...extra,
  });
const publish = (client: Client, id: string, revision = 0) =>
  client.call(`${base}/${id}/publish`, "PATCH", { revision });
const titles = async (client: Client, query = "") =>
  (await client.json<PostPage>(base + query)).posts.map(({ title }) => title);
const status = async (client: Client, id: string) =>
  (await client.call(`${base}/${id}`)).status;

/** Signs in a new person who belongs to the group. */
async function memberOf(target: Group, name: string, role = roleOf(target)) {
  const email = name.toLowerCase() + "@example.test";
  const { id } = await person(name, email);
  await member(target.id, id, role);
  await invite(id, email);
  return { id, client: await login(email) };
}

describe("Gruppenbeiträge", () => {
  it("zeigt Beiträge nur Mitgliedern und beendet den Zugang mit dem Austritt", async () => {
    const [music, youth] = [
      await group("Musik Beiträge"),
      await group("Jugend Beiträge"),
    ];
    const singer = await memberOf(music, "Beitragsgesang");
    const other = await memberOf(youth, "Beitragsjugend");
    const { id } = await write(office, music.id, "Probe am Freitag");

    expect(await titles(singer.client)).toEqual([]);
    expect(await status(singer.client, id)).toBe(404);
    // A global right reaches every group.
    expect(await titles(office, "?state=DRAFT")).toContain("Probe am Freitag");
    expect((await publish(office, id)).status).toBe(200);

    expect(await titles(singer.client)).toEqual(["Probe am Freitag"]);
    expect(await titles(office)).toContain("Probe am Freitag");
    expect(await singer.client.json<Post>(`${base}/${id}`)).toMatchObject({
      group: { id: music.id, name: "Musik Beiträge" },
      actions: [],
    });
    const foreign = await other.client.json<PostPage>(base);
    expect(foreign).toEqual({ posts: [], hasMore: false });
    expect(await titles(other.client, "?groupId=" + music.id)).toEqual([]);
    expect(await status(other.client, id)).toBe(404);
    expect((await publish(other.client, id, 1)).status).toBe(404);

    await office.add(`/api/groups/${music.id}/members`, {
      personId: singer.id,
      roleId: roleOf(music),
      state: "LEFT",
      validFrom: today,
    });
    expect(await titles(singer.client)).toEqual([]);
    expect(await status(singer.client, id)).toBe(404);
  });

  it("beschränkt Beiträge auf Rollen der eigenen Gruppe", async () => {
    const [music, youth] = [
      await group("Musik Rollen"),
      await group("Jugend Rollen"),
    ];
    const [first, second] = [roleOf(music, 0), roleOf(music, 1)];
    const chosen = await memberOf(music, "Rollenpassend", second);
    const unlike = await memberOf(music, "Rollenfremd", first);
    // The same role in another group of the type does not count.
    const elsewhere = await memberOf(youth, "Rollenanderswo", second);
    const { id } = await write(office, music.id, "Nur für wenige", {
      roleIds: [second],
    });
    await publish(office, id);

    expect(await titles(chosen.client)).toEqual(["Nur für wenige"]);
    for (const { client } of [unlike, elsewhere]) {
      expect(await titles(client)).toEqual([]);
      expect(await status(client, id)).toBe(404);
    }
    // Changing the roles takes effect at once.
    const edited = await office.call(`${base}/${id}`, "PATCH", {
      title: "Nur für andere",
      text: paragraphs("Text"),
      roleIds: [first],
      revision: 1,
    });
    expect(edited.status).toBe(200);
    expect(await titles(chosen.client)).toEqual([]);
    expect(await titles(unlike.client)).toEqual(["Nur für andere"]);
  });

  it("hält den Gruppentyp fest, solange die Gruppe Beiträge hat", async () => {
    const music = await group("Musik Typwechsel");
    const { id: usersId } = await group("Benutzer Typwechsel", "USER");
    const { typeId } = await env.db.group.findUniqueOrThrow({
      where: { id: usersId },
    });
    const { id } = await write(office, music.id, "Bleibt lesbar");
    const move = async () =>
      (
        await office.call("/api/groups/" + music.id, "PATCH", {
          name: "Musik Typwechsel",
          typeId,
          state: "ACTIVE",
        })
      ).status;
    expect(await move()).toBe(400);
    expect((await office.call(`${base}/${id}`, "DELETE")).status).toBe(200);
    expect(await move()).toBe(200);
  });

  it("trennt Schreiben und Veröffentlichen je Gruppe", async () => {
    const [music, youth] = [
      await group("Musik Redaktion"),
      await group("Jugend Redaktion"),
    ];
    const team = await group("Redaktionsrechte", "USER");
    const { client } = await memberOf(team, "Beitragsredaktion");
    await grant(team.id, "post.edit", "GROUP", music.id);

    expect(await client.json(base + "/groups")).toMatchObject([
      { id: music.id, canPublish: false },
    ]);
    const { id } = await write(client, music.id, "Neues Programm");
    expect(await titles(client, "?state=DRAFT")).toEqual(["Neues Programm"]);
    expect((await publish(client, id)).status).toBe(403);
    const foreign = await client.call(base, "POST", {
      groupId: youth.id,
      title: "Fremd",
      text: paragraphs("Text"),
      roleIds: [],
    });
    expect(foreign.status).toBe(403);

    await grant(team.id, "post.publish", "GROUP", music.id);
    expect((await publish(client, id, 5)).status).toBe(409);
    expect((await publish(client, id)).status).toBe(200);
    const hidden = await write(office, youth.id, "Jugendentwurf");
    expect((await publish(client, hidden.id)).status).toBe(404);
    expect(await titles(client, "?state=DRAFT")).toEqual([]);
  });

  it("blendet fremde Gruppen auf Wunsch aus und blättert", async () => {
    const [own, other] = [
      await group("Eigene Beiträge"),
      await group("Andere Beiträge"),
    ];
    const team = await group("Leserechte Beiträge", "USER");
    const reader = await memberOf(own, "Beitragsleser");
    await member(team.id, reader.id, roleOf(team));
    await grant(team.id, "post.read", "GROUP", other.id);
    const posts = Array.from({ length: 11 }, (_, index) => index);
    for (const index of posts)
      await publish(
        office,
        (await write(office, own.id, `Eigener ${index}`)).id,
      );
    await publish(office, (await write(office, other.id, "Anderer")).id);

    const first = await reader.client.json<PostPage>(base);
    expect(first.posts).toHaveLength(10);
    expect(first.posts[0]?.title).toBe("Anderer");
    expect(first.hasMore).toBe(true);
    expect(await titles(reader.client, "?page=2")).toEqual([
      "Eigener 1",
      "Eigener 0",
    ]);
    expect(await titles(reader.client, "?mine=true&page=2")).toEqual([
      "Eigener 0",
    ]);
  });

  it("archiviert und löscht Beiträge ohne Reste", async () => {
    const music = await group("Musik Löschen");
    const reader = await memberOf(music, "Beitragsende");
    const { id } = await write(office, music.id, "Vertraulicher Beitrag", {
      text: paragraphs("Frau Muster ist krank"),
      roleIds: [roleOf(music)],
    });
    await publish(office, id);
    const remove = () => office.call(`${base}/${id}`, "DELETE");
    expect((await remove()).status).toBe(409);
    expect(
      (await office.call(`${base}/${id}/archive`, "PATCH", { revision: 1 }))
        .status,
    ).toBe(200);
    expect(await status(reader.client, id)).toBe(404);
    expect((await remove()).status).toBe(200);
    expect(await status(office, id)).toBe(404);
    expect(await env.db.postRole.count({ where: { postId: id } })).toBe(0);
    const log = JSON.stringify(
      await env.db.auditLog.findMany({ where: { model: "Post" } }),
    );
    expect(log).toContain(id);
    expect(log).not.toContain("Vertraulicher Beitrag");
    expect(log).not.toContain("Muster");
  });
});

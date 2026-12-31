import { describe, expect, it } from "vitest";
import type { StoredPost } from "./posts.js";
import { announcePost, releasePost } from "./release.js";

const now = new Date("2027-01-06T12:00:00Z");
const later = new Date("2027-01-06T12:00:01Z");

async function release(
  overrides: Partial<StoredPost>,
  state: StoredPost["group"]["state"] = "ACTIVE",
  act = releasePost,
) {
  const post: StoredPost = {
    id: "post",
    revision: 0,
    state: "SCHEDULED",
    publishedAt: null,
    publishAt: now,
    notices: 0,
    roleIds: [],
    group: {
      id: "group",
      campusId: null,
      state,
      purpose: "TEAM",
      memberRoleIds: [],
      roleIds: [],
    },
    ...overrides,
  };
  const calls: unknown[] = [];
  const tx = {
    loadPost: () => Promise.resolve(post),
    change(...call: unknown[]) {
      calls.push(["change", ...call]);
      return Promise.resolve();
    },
    notifyReaders(_: StoredPost, version: number) {
      calls.push(["notify", version]);
      return Promise.resolve();
    },
  };
  await act("post", {
    now: () => now,
    inTransaction: (work) => work(tx),
  });
  return calls;
}

describe("releasing posts", () => {
  it("publishes a scheduled post at its time and tells the readers", async () => {
    expect(await release({})).toEqual([
      [
        "change",
        "post",
        { state: "PUBLISHED", publishedAt: now, publishAt: null, notices: 1 },
      ],
      ["notify", 1],
    ]);
  });
  it("waits for a time that was moved", async () => {
    expect(await release({ publishAt: later })).toEqual([]);
  });
  it("leaves drafts and archived posts alone", async () => {
    expect(await release({ state: "DRAFT", publishAt: null })).toEqual([]);
    expect(await release({ state: "ARCHIVED", publishAt: null })).toEqual([]);
  });
  it("tells the readers of a published post under the same version", async () => {
    const published = { state: "PUBLISHED", notices: 2 } as const;
    expect(await release(published, "ACTIVE", announcePost)).toEqual([
      ["notify", 2],
    ]);
    expect(await release({}, "ACTIVE", announcePost)).toEqual([]);
  });
  it("ignores the old time of a post that was published before", async () => {
    expect(await release({ state: "PUBLISHED", notices: 1 })).toEqual([]);
  });
  it("returns the post to a draft if the group has ended", async () => {
    expect(await release({}, "ENDED")).toEqual([
      ["change", "post", { state: "DRAFT", publishAt: null }],
    ]);
  });
});

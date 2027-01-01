import type { Permission } from "@gemeinde/contracts/access";
import { paragraphs } from "@gemeinde/contracts/rich-text";
import { describe, expect, it, vi } from "vitest";
import type { NewsletterActor, NewsletterGroup } from "./capabilities.js";
import { deliverIssue, type DeliveryTransaction } from "./delivery.js";
import {
  createIssue,
  deleteIssue,
  newsletterImageUses,
  sendIssue,
  sendTest,
  updateIssue,
  type IssueTransaction,
  type StoredIssue,
} from "./issues.js";
import {
  createNewsletter,
  listNewsletters,
  updateNewsletter,
  type NewsletterTransaction,
  type StoredNewsletter,
} from "./newsletters.js";
import {
  confirmSubscription,
  requestSubscription,
  subscribe,
  transferSubscriptions,
  type SubscriptionTransaction,
} from "./subscriptions.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const [newsletterId, issueId, groupId, personId, imageId, otherId] = [
  1, 2, 3, 4, 5, 6,
].map(uuid) as [string, string, string, string, string, string];

const choir: NewsletterGroup = {
  id: groupId,
  name: "Chor",
  campusId: null,
  state: "ACTIVE",
  purpose: "TEAM",
};
/** Manages the newsletters of one group, or of everything. */
const actor = (
  scope: "GROUP" | "GLOBAL" | "NONE" = "GROUP",
  simulation = false,
): NewsletterActor => ({
  personId,
  simulation,
  allows: (permission: Permission, target?: { groupIds?: string[] }) =>
    permission === "newsletter.manage" &&
    (scope === "GLOBAL" ||
      (scope === "GROUP" && !!target?.groupIds?.includes(groupId))),
});

function memory(
  newsletter: Partial<StoredNewsletter> = {},
  issue: Partial<StoredIssue> = {},
  answers: { subscribers?: boolean; address?: string | null } = {},
) {
  const spies = {
    create: vi.fn(() => Promise.resolve({ id: newsletterId })),
    update: vi.fn(() => Promise.resolve()),
    createIssue: vi.fn(() => Promise.resolve({ id: issueId })),
    updateIssue: vi.fn(() => Promise.resolve()),
    hasWaitingMails: vi.fn(() => Promise.resolve(false)),
    removeIssue: vi.fn(() => Promise.resolve()),
    startSending: vi.fn(() => Promise.resolve()),
    queueTest: vi.fn(() => Promise.resolve()),
  };
  const { subscribers = true, address = "a@example.test" } = answers;
  const tx: NewsletterTransaction & IssueTransaction = {
    ...spies,
    loadGroup: (id) => Promise.resolve(id === groupId ? choir : null),
    loadNewsletter: (id) =>
      Promise.resolve(
        id === newsletterId
          ? {
              id,
              name: "Chorbrief",
              revision: 1,
              archivedAt: null,
              group: choir,
              ...newsletter,
            }
          : null,
      ),
    hasIssues: () => Promise.resolve(true),
    setArchived: () => Promise.resolve(),
    removeAddress: () => Promise.resolve(),
    loadIssue: (id) =>
      Promise.resolve({
        id,
        newsletterId,
        state: "DRAFT",
        revision: 1,
        ...issue,
      }),
    imagesOf: (_, ids) => Promise.resolve(ids.filter((id) => id === imageId)),
    hasSubscribers: () => Promise.resolve(subscribers),
    addressOf: () => Promise.resolve(address),
  };
  return {
    ...spies,
    port: {
      inTransaction: <T>(work: (writes: typeof tx) => Promise<T>) => work(tx),
    },
  };
}
const settings = {
  name: "Chorbrief",
  description: "",
  groupId,
  isPublic: false,
};
const withImage = (id: string) => ({
  type: "doc" as const,
  content: [
    {
      type: "image" as const,
      attrs: {
        imageId: id,
        alt: "",
        caption: "",
        width: "full" as const,
        place: "center" as const,
      },
    },
  ],
});
const draft = { subject: "Mai", text: paragraphs("Hallo") };

describe("newsletters", () => {
  const create = (who: NewsletterActor, input = {}, port = memory().port) =>
    createNewsletter(
      who,
      { name: "newsletters.create.v1", input: { ...settings, ...input } },
      port,
    );

  it("needs the right for the group, or globally for the parish", async () => {
    await expect(create(actor())).resolves.toEqual({ id: newsletterId });
    await expect(create(actor(), { groupId: null })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(
      create(actor("GLOBAL"), { groupId: null }),
    ).resolves.toBeDefined();
    expect(() => create(actor("GLOBAL", true))).toThrow();
  });

  it("keeps the group once there are issues", async () => {
    const { port, update } = memory();
    const change = (input: object) =>
      updateNewsletter(
        actor("GLOBAL"),
        {
          name: "newsletters.update.v1",
          newsletterId,
          input: { ...settings, revision: 1, ...input },
        },
        port,
      );
    await expect(change({ groupId: null })).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(change({ revision: 0 })).rejects.toMatchObject({
      code: "conflict",
    });
    expect(update).not.toHaveBeenCalled();
    await change({ name: "Neu" });
    expect(update).toHaveBeenCalledOnce();
  });

  it("lists only what the actor manages", async () => {
    const list = (who: NewsletterActor) =>
      listNewsletters(who, {
        listNewsletters: () =>
          Promise.resolve(
            [choir, null].map((group, index) => ({
              ...settings,
              id: uuid(index + 7),
              revision: 0,
              archivedAt: null,
              group,
              subscribers: { people: 0, guests: 0 },
            })),
          ),
        listGroups: () => Promise.resolve([choir]),
      });
    expect((await list(actor())).newsletters).toHaveLength(1);
    expect((await list(actor("GLOBAL"))).newsletters).toHaveLength(2);
    await expect(list(actor("NONE"))).rejects.toMatchObject({
      code: "forbidden",
    });
  });
});

describe("issues", () => {
  const change = (input: object, port = memory().port) =>
    updateIssue(
      actor(),
      {
        name: "newsletter-issues.update.v1",
        issueId,
        input: { ...draft, revision: 1, ...input },
      },
      port,
    );
  const send = (port = memory().port, who = actor()) =>
    sendIssue(
      who,
      { name: "newsletter-issues.send.v1", issueId, input: { revision: 1 } },
      port,
    );

  it("takes images only from the folder of the group", async () => {
    const write = (id: string, port = memory().port) =>
      createIssue(
        actor("GLOBAL"),
        {
          name: "newsletter-issues.create.v1",
          newsletterId,
          input: { subject: "Mai", text: withImage(id) },
        },
        port,
      );
    await expect(write(imageId)).resolves.toEqual({ id: issueId });
    await expect(write(otherId)).rejects.toMatchObject({ code: "invalid" });
    await expect(
      write(imageId, memory({ group: null }).port),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("changes and sends drafts only", async () => {
    await expect(change({})).resolves.toEqual({ ok: true });
    await expect(change({ revision: 0 })).rejects.toMatchObject({
      code: "conflict",
    });
    const sent = memory({}, { state: "SENT" });
    await expect(change({}, sent.port)).rejects.toMatchObject({
      code: "conflict",
    });
    await expect(send(sent.port)).rejects.toMatchObject({ code: "conflict" });
    expect(sent.startSending).not.toHaveBeenCalled();
  });

  it("sends only running newsletters that somebody gets", async () => {
    const ready = memory();
    await send(ready.port);
    expect(ready.startSending).toHaveBeenCalledWith(issueId);
    await expect(
      send(memory({ archivedAt: new Date() }).port),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(
      send(memory({}, {}, { subscribers: false }).port),
    ).rejects.toMatchObject({ code: "invalid" });
    // Others learn nothing of it.
    await expect(send(ready.port, actor("NONE"))).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("tests with the own address and deletes nothing on its way", async () => {
    const test = (port = memory().port) =>
      sendTest(
        actor(),
        { name: "newsletter-issues.send-test.v1", issueId },
        port,
      );
    const { port, queueTest } = memory();
    await test(port);
    expect(queueTest).toHaveBeenCalledWith(issueId, "a@example.test", personId);
    await expect(
      test(memory({}, {}, { address: null }).port),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      deleteIssue(
        actor(),
        { name: "newsletter-issues.delete.v1", issueId },
        memory({}, { state: "SENDING" }).port,
      ),
    ).rejects.toMatchObject({ code: "conflict" });
    const waiting = memory({}, { state: "SENT" });
    waiting.hasWaitingMails.mockResolvedValue(true);
    await expect(
      deleteIssue(
        actor(),
        { name: "newsletter-issues.delete.v1", issueId },
        waiting.port,
      ),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(waiting.removeIssue).not.toHaveBeenCalled();
  });

  it("names uses of an image only to whoever manages them", () => {
    const uses = (who: NewsletterActor) =>
      newsletterImageUses(
        who,
        [{ id: issueId, subject: "Mai", newsletterId }],
        [{ id: newsletterId, group: choir }],
      );
    expect(uses(actor())).toMatchObject([{ title: "Mai", locked: false }]);
    expect(uses(actor("NONE"))).toMatchObject([
      { title: "Newsletter", locked: true },
    ]);
  });
});

describe("subscriptions", () => {
  function records(state: {
    isPublic?: boolean;
    confirmed?: boolean;
    address?: string | null;
  }) {
    const { isPublic = true, confirmed = false, address = "a@b.test" } = state;
    const spies = {
      subscribe: vi.fn(() => Promise.resolve()),
      unsubscribe: vi.fn(() => Promise.resolve()),
      requestFor: vi.fn(() => Promise.resolve({ id: otherId, confirmed })),
      mailConfirmation: vi.fn(() => Promise.resolve()),
    };
    const tx: SubscriptionTransaction = {
      ...spies,
      running: () => Promise.resolve({ isPublic }),
      addressOf: () => Promise.resolve(address),
      confirm: () => Promise.resolve(false),
      end: () => Promise.resolve(),
    };
    const limitMails = vi.fn(() => Promise.resolve());
    return {
      ...spies,
      tx,
      limitMails,
      port: {
        limitMails,
        inTransaction: <T>(
          work: (writes: SubscriptionTransaction) => Promise<T>,
        ) => work(tx),
      },
    };
  }
  const request = (port: ReturnType<typeof records>["port"], website = "") =>
    requestSubscription(
      {
        name: "newsletters.request-subscription.v1",
        input: { newsletterId, email: "g@b.test", consent: true, website },
      },
      port,
    );

  it("mails a link to new addresses and answers known ones alike", async () => {
    const fresh = records({});
    const known = records({ confirmed: true });
    expect(await request(fresh.port)).toEqual(await request(known.port));
    expect(fresh.mailConfirmation).toHaveBeenCalledWith(otherId, "g@b.test");
    expect(known.mailConfirmation).not.toHaveBeenCalled();
    expect(fresh.limitMails).toHaveBeenCalledWith("g@b.test");
  });

  it("drops bots and refuses newsletters that are not public", async () => {
    const bot = records({});
    await request(bot.port, "https://spam.test");
    expect(bot.requestFor).not.toHaveBeenCalled();
    await expect(
      request(records({ isPublic: false }).port),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("needs an address and a valid link", async () => {
    const own = (port: ReturnType<typeof records>["port"]) =>
      subscribe(
        actor("NONE"),
        { name: "newsletters.subscribe.v1", newsletterId },
        port,
      );
    await expect(own(records({ isPublic: false }).port)).resolves.toBeDefined();
    await expect(own(records({ address: null }).port)).rejects.toMatchObject({
      code: "invalid",
    });
    await expect(
      confirmSubscription(
        {
          name: "newsletters.confirm-subscription.v1",
          input: { token: "x".repeat(43) },
        },
        records({}).port,
      ),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("moves subscriptions when people are merged", async () => {
    const move = vi.fn(() => Promise.resolve());
    const remove = vi.fn(() => Promise.resolve());
    const transfer = (kept: { id: string; newsletterId: string }[]) =>
      transferSubscriptions(
        {
          name: "newsletters.transfer-person.v1",
          fromPersonId: personId,
          toPersonId: otherId,
        },
        {
          subscriptionsOf: (id) =>
            Promise.resolve(
              id === personId ? [{ id: "moved", newsletterId }] : kept,
            ),
          move,
          remove,
        },
      );
    await transfer([]);
    expect(move).toHaveBeenCalledWith("moved", otherId);
    expect(remove).not.toHaveBeenCalled();
    await transfer([{ id: "kept", newsletterId }]);
    expect(remove).toHaveBeenCalledWith("moved");
    expect(move).toHaveBeenCalledOnce();
  });
});

describe("delivery", () => {
  function run(count: number, claimed = true) {
    const enqueue = vi.fn<DeliveryTransaction["enqueue"]>((_, { email }) =>
      Promise.resolve(email !== "2@example.test"),
    );
    const advance = vi.fn<DeliveryTransaction["advance"]>(() =>
      Promise.resolve(),
    );
    const continueLater = vi.fn(() => Promise.resolve());
    const tx: DeliveryTransaction = {
      claim: () =>
        Promise.resolve(
          claimed ? { after: null, startedAt: new Date() } : null,
        ),
      subscriptions: (_, { limit }) =>
        Promise.resolve(
          Array.from({ length: Math.min(count, limit) }, (__, index) => ({
            id: String(index),
            personId: null,
            email: index ? `${index}@example.test` : null,
          })),
        ),
      enqueue,
      advance,
      continueLater,
    };
    return {
      enqueue,
      advance,
      continueLater,
      done: deliverIssue(issueId, { inTransaction: (work) => work(tx) }),
    };
  }

  it("finishes after the last mail and counts each address once", async () => {
    const { done, enqueue, advance, continueLater } = run(3);
    await done;
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(advance).toHaveBeenCalledWith(issueId, { after: null, count: 1 });
    expect(continueLater).not.toHaveBeenCalled();
  });

  it("stops at the limit and goes on later", async () => {
    const { done, advance, continueLater } = run(500);
    await done;
    expect(advance).toHaveBeenCalledWith(issueId, { after: "99", count: 98 });
    expect(continueLater).toHaveBeenCalledWith(issueId);
  });

  it("does nothing for an issue that is finished", async () => {
    const { done, advance } = run(3, false);
    await done;
    expect(advance).not.toHaveBeenCalled();
  });
});

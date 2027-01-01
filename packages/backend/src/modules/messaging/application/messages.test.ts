import { describe, expect, it, vi } from "vitest";
import type { Recipient } from "../domain/recipient.js";
import {
  previewMessage,
  queueLetters,
  queueMailMessage,
  writeLetters,
} from "./messages.js";

const uuid = (number: number) => `00000000-0000-4000-8000-00000000000${number}`;
const anna: Recipient = {
  id: uuid(1),
  firstName: "Anna",
  lastName: "Neu",
  email: "anna@example.test",
  fields: { address: "Weg 1, 12345 Ort" },
};
const ben: Recipient = {
  ...anna,
  id: uuid(2),
  firstName: "Ben",
  email: null,
  fields: {},
};
const actor = { simulation: false };
const message = { subject: "Fest", text: "Hallo {{Vorname}} {{Telefon}}" };

function memory(eligible = [anna, ben]) {
  const tx = {
    loadTemplate: () => Promise.resolve(null),
    eligibleRecipients: ({ channel }: { channel: string }) =>
      Promise.resolve(
        eligible.filter(({ email }) => channel === "LETTER" || email),
      ),
    reserveQuota: vi.fn(() => Promise.resolve()),
    log: vi.fn(() => Promise.resolve("message")),
    enqueue: vi.fn(() => Promise.resolve()),
    queueLetters: vi.fn(() => Promise.resolve()),
  };
  return {
    tx,
    inTransaction: <T>(work: (writes: typeof tx) => Promise<T>) => work(tx),
  };
}
const send = (personIds: string[], port = memory()) =>
  queueMailMessage(
    { name: "mail-messages.queue.v1", input: { ...message, personIds } },
    actor,
    port,
  );

describe("sending messages", () => {
  it("mails everybody a text of their own and logs it", async () => {
    const port = memory();
    expect(await send([anna.id], port)).toEqual({ count: 1 });
    expect(port.tx.log).toHaveBeenCalledWith({
      channel: "EMAIL",
      ...message,
      recipientIds: [anna.id],
    });
    expect(port.tx.enqueue).toHaveBeenCalledWith("message", {
      to: anna.email,
      recipientId: anna.id,
      subject: "Fest",
      text: "Hallo Anna ",
    });
  });

  it("refuses people whom the actor may not write to", async () => {
    await expect(send([anna.id, ben.id])).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(send([])).rejects.toMatchObject({ code: "invalid" });
  });

  it("queues letters also for people without a mail address", async () => {
    const port = memory();
    const input = { ...message, personIds: [ben.id] };
    expect(
      await queueLetters({ name: "letters.queue.v1", input }, actor, port),
    ).toEqual({ id: "message" });
    expect(port.tx.queueLetters).toHaveBeenCalledWith("message");
    expect(port.tx.enqueue).not.toHaveBeenCalled();
  });
});

describe("previewing", () => {
  const preview = (personId: string, channel: "EMAIL" | "LETTER") =>
    previewMessage(
      {
        name: "mail-messages.preview.v1",
        input: { ...message, personId, channel },
      },
      memory().tx.eligibleRecipients,
    );
  it("names placeholders that stay empty", async () => {
    expect(await preview(anna.id, "LETTER")).toEqual({
      to: "Weg 1\n12345 Ort",
      subject: "Fest",
      text: "Hallo Anna ",
      missing: ["Telefon"],
    });
  });
  it("hides people who cannot be reached this way", async () => {
    await expect(preview(ben.id, "EMAIL")).rejects.toMatchObject({
      code: "not_found",
    });
    expect(await preview(ben.id, "LETTER")).toMatchObject({ to: null });
  });
});

describe("writing letters", () => {
  const pending = {
    ...message,
    senderId: uuid(9),
    recipientIds: [anna.id, uuid(5)],
  };
  async function write(
    message: typeof pending | null,
    store = vi.fn(() => Promise.resolve(true)),
  ) {
    const print = vi.fn(() => Promise.resolve(new Uint8Array([1])));
    await writeLetters("message", {
      pending: () => Promise.resolve(message),
      eligibleRecipients: () => Promise.resolve([anna, ben]),
      print,
      store,
    });
    return { print, store };
  }
  it("prints those whom the sender may still write to", async () => {
    const { print, store } = await write(pending);
    expect(print).toHaveBeenCalledWith([
      {
        address: ["Anna Neu", "Weg 1", "12345 Ort"],
        subject: "Fest",
        text: "Hallo Anna ",
      },
    ]);
    expect(store).toHaveBeenCalledWith("message", new Uint8Array([1]), [
      anna.id,
    ]);
  });
  it("prints anew if a recipient went away meanwhile", async () => {
    const store = vi
      .fn(() => Promise.resolve(true))
      .mockResolvedValueOnce(false);
    const { print } = await write(pending, store);
    expect(print).toHaveBeenCalledTimes(2);
    expect(store).toHaveBeenCalledTimes(2);
  });
  it("does nothing for a file that exists", async () => {
    expect((await write(null)).print).not.toHaveBeenCalled();
  });
});

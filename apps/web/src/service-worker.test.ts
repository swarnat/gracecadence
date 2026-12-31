import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const origin = "https://gemeinde.example.org";
type Handler = (event: object) => void;

/** Runs the service worker with the parts of a browser that hints need. */
function serviceWorker(pages: object[] = []) {
  const handlers = new Map<string, Handler>();
  const showNotification = vi.fn().mockResolvedValue(undefined);
  const openWindow = vi.fn().mockResolvedValue(undefined);
  const self = {
    addEventListener: (name: string, handler: Handler) =>
      handlers.set(name, handler),
    location: { origin },
    registration: { showNotification },
    clients: { matchAll: () => Promise.resolve(pages), openWindow },
  };
  runInContext(
    readFileSync(resolve(__dirname, "../public/sw.js"), "utf8"),
    createContext({ self, URL }),
  );
  /** Fires an event and waits for the work that it announces. */
  async function fire(name: string, event: object) {
    const work: unknown[] = [];
    handlers.get(name)?.({
      ...event,
      waitUntil: (promise: unknown) => work.push(promise),
    });
    await Promise.all(work);
  }
  return { fire, showNotification, openWindow };
}

describe("hints of the service worker", () => {
  it("shows the text and remembers where it leads", async () => {
    const worker = serviceWorker();
    const message = { id: "n1", path: "/meine-dienste", text: "Neues" };
    await worker.fire("push", { data: { json: () => message } });
    expect(worker.showNotification).toHaveBeenCalledWith(
      "Gemeindeplanung",
      expect.objectContaining({
        body: "Neues",
        tag: "n1",
        data: { path: "/meine-dienste" },
      }),
    );
  });

  it("opens the page in the running app or in a new window", async () => {
    const notification = { close: vi.fn(), data: { path: "/meine-dienste" } };
    const address = origin + "/meine-dienste";
    const closed = serviceWorker();
    await closed.fire("notificationclick", { notification });
    expect(notification.close).toHaveBeenCalled();
    expect(closed.openWindow).toHaveBeenCalledWith(address);

    const page = { focus: vi.fn(), navigate: vi.fn() };
    const running = serviceWorker([page]);
    await running.fire("notificationclick", { notification });
    expect(page.navigate).toHaveBeenCalledWith(address);
    expect(running.openWindow).not.toHaveBeenCalled();
  });
});

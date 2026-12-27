import { expect, it } from "vitest";
import { createTurns } from "./turns";

function gate() {
  let open = () => {};
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { opened, open: () => open() };
}

it("runs work with the same key one after another, also after a failure", async () => {
  const inTurn = createTurns();
  const first = gate();
  const log: string[] = [];
  const failing = inTurn("a", async () => {
    log.push("first starts");
    await first.opened;
    log.push("first ends");
    throw new Error("rejected");
  });
  const second = inTurn("a", () => {
    log.push("second");
    return Promise.resolve(2);
  });
  await inTurn("b", () => Promise.resolve(log.push("other key")));
  first.open();
  await expect(failing).rejects.toThrow("rejected");
  expect(await second).toBe(2);
  expect(log).toEqual(["first starts", "other key", "first ends", "second"]);
});

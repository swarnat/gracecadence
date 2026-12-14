import { describe, expect, it } from "vitest";
import { useConfirm, useConfirmRequest } from "./confirm";

const options = {
  title: "Person archivieren",
  message: "Die Person erscheint nicht mehr in Listen.",
  action: "Archivieren",
  danger: true,
};

describe("useConfirm", () => {
  it("resolves true when the main action is chosen", async () => {
    const confirm = useConfirm();
    const { pending, answer } = useConfirmRequest();
    const asked = confirm(options);
    expect(pending.value).toMatchObject(options);
    answer(true);
    await expect(asked).resolves.toBe(true);
    expect(pending.value).toBeUndefined();
  });

  it("resolves false on cancel", async () => {
    const asked = useConfirm()(options);
    useConfirmRequest().answer(false);
    await expect(asked).resolves.toBe(false);
  });

  it("declines an open question when a new one starts", async () => {
    const confirm = useConfirm();
    const first = confirm(options);
    const second = confirm({ ...options, title: "Zweite Frage" });
    await expect(first).resolves.toBe(false);
    expect(useConfirmRequest().pending.value?.title).toBe("Zweite Frage");
    useConfirmRequest().answer(true);
    await expect(second).resolves.toBe(true);
  });
});

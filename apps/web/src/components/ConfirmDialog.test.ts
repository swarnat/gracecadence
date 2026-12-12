// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import { useConfirm } from "../confirm";
import { testPlugins } from "../test-plugins";
import ConfirmDialog from "./ConfirmDialog.vue";

function buttons() {
  return [...document.body.querySelectorAll(".confirm-dialog button")];
}

describe("ConfirmDialog", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("shows title, consequence and actions in design-system order", async () => {
    const wrapper = mount(ConfirmDialog, {
      global: { plugins: testPlugins },
      attachTo: document.body,
    });
    const answer = useConfirm()({
      title: "Person archivieren",
      message: "Die Person erscheint nicht mehr in Listen.",
      action: "Archivieren",
      danger: true,
    });
    await flushPromises();
    const dialog = document.body.querySelector(".confirm-dialog");
    expect(dialog?.getAttribute("role")).toBe("alertdialog");
    expect(dialog?.textContent).toContain("Person archivieren");
    expect(dialog?.textContent).toContain(
      "Die Person erscheint nicht mehr in Listen.",
    );
    expect(buttons().map((button) => button.textContent.trim())).toEqual([
      "Abbrechen",
      "Archivieren",
    ]);
    (buttons()[1] as HTMLButtonElement).click();
    await expect(answer).resolves.toBe(true);
    wrapper.unmount();
  });

  it("declines when Abbrechen is chosen", async () => {
    const wrapper = mount(ConfirmDialog, {
      global: { plugins: testPlugins },
      attachTo: document.body,
    });
    const answer = useConfirm()({
      title: "Einteilung zurückziehen",
      message: "Die Person wird aus dem Dienst entfernt.",
      action: "Zurückziehen",
    });
    await flushPromises();
    (buttons()[0] as HTMLButtonElement).click();
    await expect(answer).resolves.toBe(false);
    wrapper.unmount();
  });
});

// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import { testPlugins } from "../test-plugins";
import FormActions from "./FormActions.vue";

const global = { plugins: testPlugins };

describe("FormActions", () => {
  it("puts Abbrechen before the main action", () => {
    const wrapper = mount(FormActions, {
      props: { label: "Speichern", cancelable: true },
      slots: { default: "<button>Rolle hinzufügen</button>" },
      global,
    });
    const labels = wrapper.findAll("button").map((button) => button.text());
    expect(labels).toEqual(["Rolle hinzufügen", "Abbrechen", "Speichern"]);
  });

  it("submits the surrounding form by default and hides Abbrechen", () => {
    const wrapper = mount(FormActions, {
      props: { label: "Anlegen" },
      global,
    });
    const buttons = wrapper.findAll("button");
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.attributes("type")).toBe("submit");
  });

  it("emits cancel and submit for button actions", async () => {
    const wrapper = mount(FormActions, {
      props: { label: "Archivieren", cancelable: true, submitType: "button" },
      global,
    });
    const [cancel, submit] = wrapper.findAll("button");
    await cancel?.trigger("click");
    await submit?.trigger("click");
    expect(wrapper.emitted("cancel")).toHaveLength(1);
    expect(wrapper.emitted("submit")).toHaveLength(1);
    expect(submit?.attributes("type")).toBe("button");
  });

  it("disables the main action while busy", () => {
    const wrapper = mount(FormActions, {
      props: { label: "Speichern", busy: true },
      global,
    });
    expect(wrapper.find("button").attributes("disabled")).toBeDefined();
  });
});
